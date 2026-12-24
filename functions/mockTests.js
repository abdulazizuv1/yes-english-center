// The mock tests on the server: a student gets a test without its answers,
// the PIN is checked here, and the finished answers are marked and saved
// here. Firestore rules let only staff read the test documents and let nobody
// write a Reading, Listening or full mock result from a browser.
//
//   { action: "list", type }                     → { tests: [{ id, title, description }] }
//   { action: "types", tests: { type: [ids] } }  → { types: { "type:id": map } }  (questionTypes.js)
//   { action: "open", type, testId, pin }        → { test }, or { pinNeeded, title }
//   { action: "submit", type, testId, attemptId, answers, ... } → { id, score, total }
//   { action: "review", type, resultId }         → { test } with answers, for a result the caller may see
//
// Marking uses the test pages' own engine, copied into ./mock (sync-mock.mjs).

import { db, FieldValue } from "./firebase.js";
import { isDocId } from "./access.js";
import { hit, LIMITS } from "./leadGuard.js";
import { typeMapOf } from "./questionTypes.js";
import { withoutKeys } from "./mock/engine/keys.js";
import { gradeItems } from "./mock/engine/grade.js";
import { numberQuestions, buildItems } from "./mock/reading/components/questions.js";
import { buildParts } from "./mock/listening/components/questions.js";
import { listeningData, readingData, countWords } from "./mock/full/shape.js";

export const TEST_COLLECTIONS = {
  reading: "readingTests",
  listening: "listeningTests",
  writing: "writingTests",
  fullmock: "fullmockTests",
};
const RESULTS = { reading: "resultsReading", listening: "resultsListening", fullmock: "resultFullmock" };

const stamp = () => FieldValue.serverTimestamp();
const no = (status, error) => ({ status, body: { error } });
const ok = (body) => ({ status: 200, body });
const own = (map, key) => (Object.hasOwn(map, String(key)) ? map[key] : null);

async function readTest(type, testId) {
  const snap = await db.collection(TEST_COLLECTIONS[type]).doc(testId).get();
  return snap.exists ? snap.data() : null;
}

/* ── the PIN ── */

// some writing tests keep their tasks, and the PIN, one level down
const pinOf = (test, testId) => String(test.accessPin ?? test[testId]?.accessPin ?? "").trim();

const passRef = (uid, type, testId) => db.collection("testAccess").doc(`${uid}_${type}_${testId}`);

/**
 * null when the PIN is right (that is noted, so the answers are accepted at
 * the end), otherwise a refusal. Ten wrong PINs in ten minutes close the
 * window for a while: a six-digit PIN could be guessed otherwise.
 */
async function checkPin(uid, type, testId, wanted, given) {
  const key = `w_${uid}`;
  if (!(await hit(key, LIMITS.wrongPins, { record: false }))) return no(429, "pin-limit");
  if (String(given).trim() !== wanted) {
    await hit(key, LIMITS.wrongPins);
    return no(403, "pin");
  }
  await passRef(uid, type, testId).set({ uid, type, testId, at: stamp() });
  return null;
}

/* ── marking ── */

/** What the student sent, cut down to what an answer can be. */
function cleanAnswers(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const text = (v) => (typeof v === "string" || typeof v === "number" ? String(v).slice(0, 500) : null);
  for (const [name, value] of Object.entries(raw).slice(0, 200)) {
    const id = name.replace(/^reading_/, "");   // sittings begun before the server marked them
    if (!/^[A-Za-z0-9][\w:-]{0,60}$/.test(id)) continue;
    if (value && typeof value === "object") {
      // cards dragged onto slots: { slot: card }
      const inner = Object.entries(value).slice(0, 50).filter(([k, v]) => /^[A-Za-z0-9][\w-]{0,60}$/.test(k) && text(v) !== null);
      if (!Array.isArray(value) && inner.length) out[id] = Object.fromEntries(inner.map(([k, v]) => [k, text(v)]));
    } else if (text(value) !== null) {
      out[id] = text(value);
    }
  }
  return out;
}

/** { score, total, answers, correctAnswers } in the shape reading results have always had. */
export function markReading(test, answers) {
  const passages = JSON.parse(JSON.stringify(test.passages || []));   // numbering writes into the test
  numberQuestions(passages);
  const graded = gradeItems(buildItems(passages).flat(), answers);
  const out = { score: graded.correct, total: graded.total, answers: {}, correctAnswers: {} };
  graded.rows.forEach((r) => {
    out.answers[r.id] = typeof r.user === "string" ? r.user.trim().toLowerCase() : r.user ?? "";
    out.correctAnswers[r.id] = r.expected.map((a) => String(a).toLowerCase());
  });
  return out;
}

/** The same for listening, whose results keep the letters as typed. */
export function markListening(test, answers) {
  const kept = test.sections || test.parts?.sections || (Array.isArray(test.parts) ? test.parts : []);
  const { items } = buildParts(JSON.parse(JSON.stringify(kept)));
  const graded = gradeItems(items.flat(), answers);
  const out = { score: graded.correct, total: graded.total, answers: {}, correctAnswers: {} };
  graded.rows.forEach((r) => {
    out.answers[r.id] = r.user ?? null;
    out.correctAnswers[r.id] = r.expected;
  });
  return out;
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const seconds = (v) => (Number.isFinite(v) && v > 0 ? Math.min(Math.round(v), 7 * 24 * 60 * 60) : 0);
const essay = (v) => (typeof v === "string" ? v.slice(0, 60000) : "");

/** The result document: the shapes the result pages, the dashboard and the study plan read. */
export function resultOf(type, test, body, member) {
  const who = { userId: member.uid, name: member.email || "unknown" };
  const practice = body.mode === "analyse" ? { mode: "analyse" } : {};

  if (type === "reading") {
    const m = markReading(test, cleanAnswers(body.answers));
    return { ...who, testId: body.testId, ...m, timeSpent: seconds(body.timeSpent), ...practice };
  }
  if (type === "listening") {
    const m = markListening(test, cleanAnswers(body.answers));
    return {
      ...who, testId: body.testId, ...m, percentage: pct(m.score, m.total),
      timeSpent: seconds(body.timeSpent), completedAt: new Date().toISOString(), ...practice,
    };
  }

  const L = markListening(listeningData(test), cleanAnswers(body.listening?.answers));
  const R = markReading(readingData(test), cleanAnswers(body.reading?.answers));
  // full mock results have always kept reading under reading_q1, reading_q2 ...
  const prefixed = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`reading_${k}`, v]));
  const task1 = essay(body.writing?.task1);
  const task2 = essay(body.writing?.task2);
  const w1 = countWords(task1);
  const w2 = countWords(task2);
  return {
    ...who,
    email: who.name,
    testId: body.testId,
    testTitle: test.title || "IELTS Full Mock Test",

    listeningScore: L.score,
    listeningTotal: L.total,
    listeningTimeSpent: seconds(body.listening?.timeSpent),
    listeningAnswers: L.answers,
    listeningCorrectAnswers: L.correctAnswers,

    readingScore: R.score,
    readingTotal: R.total,
    readingTimeSpent: seconds(body.reading?.timeSpent),
    readingAnswers: prefixed(R.answers),
    readingCorrectAnswers: prefixed(R.correctAnswers),

    writingAnswers: { task1, task2 },
    task1WordCount: w1,
    task2WordCount: w2,
    totalWritingWords: w1 + w2,

    totalScore: L.score + R.score,
    totalPossible: L.total + R.total,
    overallPercentage: pct(L.score + R.score, L.total + R.total),
    listeningPercentage: pct(L.score, L.total),
    readingPercentage: pct(R.score, R.total),

    submittedAt: new Date().toISOString(),
  };
}

const receipt = (id, r) => ({
  id,
  score: r.score ?? r.totalScore,
  total: r.total ?? r.totalPossible,
  ...(r.listeningScore === undefined ? {} : { listeningScore: r.listeningScore, readingScore: r.readingScore }),
});

/* ── the actions ── */

const ACTIONS = {
  async list(member, { type }) {
    const col = own(TEST_COLLECTIONS, type);
    if (!col) return no(400, "type");
    const snap = await db.collection(col).select("title", "name", "description").get();
    return ok({ tests: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  },

  async types(member, { tests }) {
    const refs = [];
    for (const type of Object.keys(RESULTS)) {
      const ids = Array.isArray(tests?.[type]) ? [...new Set(tests[type])] : [];
      ids.filter(isDocId).slice(0, 300).forEach((id) => refs.push([type, db.collection(TEST_COLLECTIONS[type]).doc(id)]));
    }
    if (!refs.length) return ok({ types: {} });
    const snaps = await db.getAll(...refs.map(([, ref]) => ref));
    const types = {};
    snaps.forEach((snap, i) => {
      const key = `${refs[i][0]}:${snap.id}`;
      try {
        types[key] = snap.exists ? typeMapOf(refs[i][0], snap.data()) : {};
      } catch (err) {
        console.error(`Could not read the question types of ${key}:`, err);
        types[key] = {};
      }
    });
    return ok({ types });
  },

  async open(member, { type, testId, pin }) {
    if (!own(TEST_COLLECTIONS, type) || !isDocId(testId)) return no(400, "test");
    const test = await readTest(type, testId);
    if (!test) return no(404, "not-found");
    const wanted = pinOf(test, testId);
    if (wanted) {
      if (pin === undefined || pin === null || pin === "") return ok({ pinNeeded: true, title: test.title || "" });
      const refusal = await checkPin(member.uid, type, testId, wanted, pin);
      if (refusal) return refusal;
    }
    return ok({ test: withoutKeys(test) });
  },

  async submit(member, body) {
    const { type, testId, attemptId, pin } = body;
    if (!own(RESULTS, type) || !isDocId(testId)) return no(400, "test");
    if (typeof attemptId !== "string" || !/^[\w.-]{8,200}$/.test(attemptId)) return no(400, "attempt");

    // one sitting has one result id: sending it again is answered with what
    // was saved the first time
    const ref = db.collection(RESULTS[type]).doc(attemptId);
    const saved = async () => {
      const snap = await ref.get();
      if (!snap.exists) return null;
      return snap.get("userId") === member.uid ? ok(receipt(attemptId, snap.data())) : no(409, "taken");
    };
    const before = await saved();
    if (before) return before;

    const test = await readTest(type, testId);
    if (!test) return no(404, "not-found");
    // the result shows the right answers, so a test with a PIN is marked
    // only for a student who has given it
    const wanted = pinOf(test, testId);
    if (wanted) {
      const passed = (await passRef(member.uid, type, testId).get()).exists;
      if (!passed && !pin) return no(403, "pin-needed");
      const refusal = passed ? null : await checkPin(member.uid, type, testId, wanted, pin);
      if (refusal) return refusal;
    }

    const result = resultOf(type, test, body, member);
    try {
      await ref.create({ ...result, createdAt: stamp() });
    } catch (err) {
      const other = err?.code === 6 ? await saved() : null;   // sent twice at the same moment
      if (other) return other;
      throw err;
    }
    return ok(receipt(attemptId, result));
  },

  async review(member, { type, resultId }) {
    if (!own(RESULTS, type) || !isDocId(resultId)) return no(400, "result");
    const snap = await db.collection(RESULTS[type]).doc(resultId).get();
    if (!snap.exists) return no(404, "not-found");
    const r = snap.data();
    const mine = r.userId === member.uid || (!!member.email && [r.email, r.name].includes(member.email));
    if (!mine && !["admin", "teacher"].includes(member.role)) return no(403, "not-yours");
    const testId = r.testId || "test-1";
    const test = isDocId(testId) ? await readTest(type, testId) : null;
    if (!test) return no(404, "not-found");
    delete test.accessPin;
    return ok({ test });
  },
};

/** One request of a signed-in member of the centre → { status, body }. */
export async function handleTests(member, body) {
  const action = own(ACTIONS, body?.action);
  if (!action) return no(400, "action");
  return action(member, body);
}

/** The full mock result behind a Telegram notice: this student's own, or null. */
export async function fullmockResult(uid, { resultId, testId } = {}) {
  const col = db.collection(RESULTS.fullmock);
  if (isDocId(resultId)) {
    const snap = await col.doc(resultId).get();
    return snap.exists && snap.get("userId") === uid ? snap.data() : null;
  }
  // pages opened before December 2026 name only the test: take the newest result
  const snap = await col.where("userId", "==", uid).get();
  const at = (d) => d.get("createdAt")?.toMillis?.() || 0;
  return snap.docs.filter((d) => d.get("testId") === testId).sort((a, b) => at(b) - at(a))[0]?.data() || null;
}
