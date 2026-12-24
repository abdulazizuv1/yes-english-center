// ═══════════════════════════════════════════════════════════════════════
// Mark the saved Reading, Listening and full mock results again.
//
// A result keeps the answer keys of the day it was sat. After a key has
// been corrected in a test this script gives the old results the
// corrected key and counts the score again with the engine's own grader
// (pages/mock/engine/grade.js), so the result page, the dashboard and
// the score agree.
//
//   node mock-tests/scripts/rescore-results.mjs --before <folder>            what would change
//   node mock-tests/scripts/rescore-results.mjs --before <folder> --apply    write it
//     --results <folder>   read the results from backup files, not Firestore (never writes)
//     --tests <folder>     read today's tests from files, not Firestore
//     --dump <file>        save every planned write as JSON
//     --list               print every result whose score changes
//
// <folder> holds the tests as they were BEFORE the correction
// (readingTests.json, listeningTests.json, fullmockTests.json; each
// {id: document}). Make that backup before touching any key.
//
// Rules:
// - a result is matched to the test by its stored keys, so one sat on an
//   older version of a test (other questions under the same numbers)
//   keeps its own keys; only the marking rules are applied to it;
// - the first score is kept in `scoreBefore`; running it again is safe.
// ═══════════════════════════════════════════════════════════════════════
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { gradeItem, textAnswerCorrect } from "../../pages/mock/engine/grade.js";
import { numberQuestions, buildItems } from "../../pages/mock/reading/components/questions.js";
import { buildParts } from "../../pages/mock/listening/components/questions.js";
import { listeningData, readingData } from "../../pages/mock/full/shape.js";

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };
const has = (name) => process.argv.includes(`--${name}`);
const beforeDir = arg("before");
if (!beforeDir) { console.error("--before <folder> is needed, see the top of this file"); process.exit(2); }
const APPLY = has("apply") && !arg("results") && !arg("tests");

// ── December 2026: three listening tests had lost questions, and the rest
// had moved down. Where a question of the broken test is today:
const MOVED = {
  "L test-5": (n) => n + 10,
  "L test-17": (n) => (n >= 35 ? n + 3 : n),
  "L test-27": (n) => n + 6,
};
// Edited after the sitting so much that the old answers mean something else.
const KEEP = new Set([14, 15, 16, 17, 18, 19].map((n) => `R test-41 ${n}`).concat([21, 22, 23].map((n) => `R test-13 ${n}`)));
// Both the old and the new wording earn the mark.
const EITHER = new Set(["R test-7 16", "F-R test-7 16", "L test-7 2", "R test-32 26"]); // R 32: its sentence was missing from the passage

/* ── tests ── */

let db = null;
if (!arg("results") || !arg("tests")) {
  const require = createRequire(new URL("../../functions/package.json", import.meta.url));
  const { cert, initializeApp } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");
  initializeApp({ credential: cert(JSON.parse(readFileSync(new URL("../serviceAccountKey.json", import.meta.url)))) });
  db = getFirestore();
}
const fromFile = (dir, name) => JSON.parse(readFileSync(`${dir.replace(/\/$/, "")}/${name}.json`, "utf8"));
async function collection(dir, name) {
  if (dir) return fromFile(dir, name);
  const snap = await db.collection(name).get();
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
}

const num = (id) => Number(String(id).match(/\d+/)?.[0]);
const norm = (key) => (Array.isArray(key) ? key : [key]).map((x) => String(x ?? "").toLowerCase().trim()).filter(Boolean).join("|");

/** { keys: {n: [..]}, options: {n: [{label, text}]}, pairs: [[n, n]] } */
function readTest(kind, raw) {
  const doc = JSON.parse(JSON.stringify(raw));
  let parts;
  if (kind === "R" || kind === "F-R") {
    const passages = kind === "R" ? doc.passages : readingData(doc).passages;
    numberQuestions(passages);
    parts = buildItems(passages);
  } else {
    const data = kind === "L" ? doc : listeningData(doc);
    parts = buildParts(data.parts?.sections ?? data.sections).items;
  }
  const out = { keys: {}, options: {}, pairs: [] };
  parts.flat().filter((i) => i.kind !== "content").forEach((item) => {
    const rows = gradeItem(item, {});
    const options = (item.options || []).filter((o) => o && typeof o === "object" && o.label);
    rows.forEach((r) => { out.keys[num(r.id)] = r.expected; out.options[num(r.id)] = options; });
    if (item.kind === "multi-select") out.pairs.push(rows.map((r) => num(r.id)));
  });
  return out;
}

const SOURCE = { R: "readingTests", L: "listeningTests", "F-R": "fullmockTests", "F-L": "fullmockTests" };
const before = {}, today = {};
for (const name of new Set(Object.values(SOURCE))) {
  before[name] = fromFile(beforeDir, name);
  today[name] = await collection(arg("tests"), name);
}
const cache = new Map();
function versions(kind, testId) {
  const id = `${kind} ${testId}`;
  if (!cache.has(id)) {
    const now = today[SOURCE[kind]][testId];
    const old = before[SOURCE[kind]][testId] ?? now;
    const ok = (d) => d && (d.passages || d.parts || d.stages);
    cache.set(id, ok(now) && ok(old) ? { old: readTest(kind, old), now: readTest(kind, now) } : null);
  }
  return cache.get(id);
}

/* ── which of today's questions each stored one is ── */

function place(kind, testId, stored) {
  const v = versions(kind, testId);
  if (!v) return null;
  const name = `${kind} ${testId}`;
  const ids = Object.keys(stored).filter((id) => !Number.isNaN(num(id)));
  const had = Object.fromEntries(ids.map((id) => [num(id), norm(stored[id])]));
  const agree = (keys) => ids.filter((id) => norm(keys[num(id)] ?? "") === had[num(id)]).length;
  const a = agree(v.old.keys), b = agree(v.now.keys);
  const isNow = b > a;
  const base = isNow ? v.now.keys : v.old.keys;
  const most = Math.max(a, b) / ids.length >= 0.8;
  const move = (n) => (isNow || !MOVED[name] ? n : MOVED[name](n));
  const at = {};
  ids.forEach((id) => {
    const n = num(id);
    if (had[n] === norm(base[n] ?? "")) { at[id] = move(n); return; }
    // four or more keys in a row standing some places away: the numbers moved
    let best = null;
    for (let d = -34; d <= 10; d++) {
      const same = (i) => i in had && i + d in base && had[i] === norm(base[i + d]);
      if (!d || !same(n)) continue;
      let run = 1;
      for (let i = n - 1; same(i); i--) run++;
      for (let i = n + 1; same(i); i++) run++;
      if (run >= 4 && run > (best?.run || 0)) best = { run, d };
    }
    if (best) at[id] = move(n + best.d);
    else if (most && !KEEP.has(`${name} ${move(n)}`)) at[id] = move(n);
  });
  return { at, now: v.now, renumber: !isNow && !!MOVED[name], name };
}

/* ── an answer picked from a list that had untidy letters ── */

const CYRILLIC = { А: "A", В: "B", С: "C", Е: "E", Н: "H", К: "K", М: "M", О: "O", Р: "P", Т: "T", Х: "X", а: "a", с: "c", е: "e", о: "o", р: "p", х: "x" };
const flat = (s) => String(s).replace(/<[^>]+>/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();
function tidy(user, options) {
  if (typeof user !== "string" || !user.trim() || !options?.length) return user;
  const s = [...user].map((c) => CYRILLIC[c] || c).join("");
  const is = (o) => {
    const l = flat(o.label), u = flat(s), t = flat(o.text || "");
    return u === l || u === `paragraph ${l}` || u === `section ${l}` || (t && (u === t || u === `${l} ${t}`));
  };
  const hit = options.filter(is);
  if (hit.length !== 1) return user;
  return user.trim() === user.trim().toLowerCase() ? String(hit[0].label).toLowerCase() : hit[0].label;
}

/* ── one sitting ── */

function rescore(kind, testId, answers, stored) {
  const p = place(kind, testId, stored);
  const rows = Object.keys(stored).map((id) => {
    const n = p?.at[id];
    const own = stored[id];
    let key = own;
    if (n !== undefined && p.now.keys[n]?.length) {
      key = p.now.keys[n].map(String);
      if (kind.endsWith("R")) key = key.map((k) => k.toLowerCase());
      if (EITHER.has(`${p.name} ${n}`)) key = [...new Set([...key, ...[own].flat()])];
      if (!Array.isArray(own)) key = key.join(", ");
    }
    const user = n === undefined ? answers?.[id] : tidy(answers?.[id], p.now.options[n]);
    return { id, n, key, user, newId: p?.renumber && n !== undefined ? id.replace(/\d+/, n) : id };
  });
  // "choose two": the letters count in any order, so each stands by its own key
  (p?.now.pairs || []).forEach((pair) => {
    const group = pair.map((n) => rows.find((r) => r.n === n));
    if (group.some((r) => !r)) return;
    const left = [...new Set(group.map((r) => r.user).filter((u) => u !== undefined && u !== null && String(u).trim()))];
    const right = group.map((r) => {
      const i = left.findIndex((u) => textAnswerCorrect(u, [r.key].flat()));
      return i < 0 ? undefined : left.splice(i, 1)[0];
    });
    group.forEach((r, i) => { r.user = right[i] ?? left.shift() ?? (kind.endsWith("R") ? "" : null); });
  });
  const ids = rows.map((r) => r.newId);
  const renumbered = new Set(ids).size === ids.length;
  const out = { answers: { ...answers }, correctAnswers: {}, score: 0, count: rows.length, renumber: !!p?.renumber && renumbered, known: !!p };
  if (out.renumber) out.answers = {};
  rows.forEach((r) => {
    const id = out.renumber ? r.newId : r.id;
    if (r.user !== undefined) out.answers[id] = r.user;
    out.correctAnswers[id] = r.key;
    if (textAnswerCorrect(r.user, [r.key].flat())) out.score++;
  });
  return out;
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
// the tests that were short of questions: a mark is out of what could be answered
const totalOf = (kind, testId, count, total) => (MOVED[`${kind} ${testId}`] ? count : total);
const same = (a, b) => {
  const s = (o) => JSON.stringify(Object.entries(o || {}).sort(([x], [y]) => x.localeCompare(y)));
  return s(a) === s(b);
};

/* ── all results ── */

const stats = {};
const writes = [];
function note(where, testId, old, now, total) {
  const s = (stats[where] ??= { results: 0, up: 0, down: 0, plus: 0, minus: 0, keys: 0 });
  if (now > old) { s.up++; s.plus += now - old; } else if (now < old) { s.down++; s.minus += old - now; } else s.keys++;
  if (has("list") && now !== old) console.log(`${where} ${testId}  ${old} -> ${now} of ${total}`);
}

for (const [name, kind] of [["resultsReading", "R"], ["resultsListening", "L"]]) {
  const all = await collection(arg("results"), name);
  (stats[name] = { results: 0, up: 0, down: 0, plus: 0, minus: 0, keys: 0 }).results = Object.keys(all).length;
  for (const [id, r] of Object.entries(all)) {
    if (!r.testId || !Object.keys(r.correctAnswers || {}).length) continue;
    const x = rescore(kind, r.testId, r.answers, r.correctAnswers);
    const total = totalOf(kind, r.testId, x.count, r.total);
    if (x.score === r.score && total === r.total && same(x.answers, r.answers) && same(x.correctAnswers, r.correctAnswers)) continue;
    note(name, r.testId, r.score, x.score, total);
    writes.push([name, id, {
      answers: x.answers, correctAnswers: x.correctAnswers, score: x.score, total,
      ...("percentage" in r ? { percentage: pct(x.score, total) } : {}),
      ...(x.score !== r.score && r.scoreBefore === undefined ? { scoreBefore: r.score } : {}),
    }]);
  }
}
{
  const name = "resultFullmock";
  const all = await collection(arg("results"), name);
  stats[name] = { results: Object.keys(all).length, up: 0, down: 0, plus: 0, minus: 0, keys: 0 };
  for (const [id, r] of Object.entries(all)) {
    if (!r.testId || typeof r.listeningScore !== "number" || typeof r.readingScore !== "number") continue;
    const L = rescore("F-L", r.testId, r.listeningAnswers, r.listeningCorrectAnswers || {});
    const R = rescore("F-R", r.testId, r.readingAnswers, r.readingCorrectAnswers || {});
    if (L.score === r.listeningScore && R.score === r.readingScore && same(L.answers, r.listeningAnswers) && same(R.answers, r.readingAnswers)
      && same(L.correctAnswers, r.listeningCorrectAnswers) && same(R.correctAnswers, r.readingCorrectAnswers)) continue;
    const old = r.listeningScore + r.readingScore;
    const now = L.score + R.score;
    const max = r.listeningTotal + r.readingTotal;
    note(name, r.testId, old, now, max);
    writes.push([name, id, {
      listeningAnswers: L.answers, listeningCorrectAnswers: L.correctAnswers, listeningScore: L.score, listeningPercentage: pct(L.score, r.listeningTotal),
      readingAnswers: R.answers, readingCorrectAnswers: R.correctAnswers, readingScore: R.score, readingPercentage: pct(R.score, r.readingTotal),
      totalScore: now, overallPercentage: pct(now, max),
      ...((L.score !== r.listeningScore || R.score !== r.readingScore) && r.scoreBefore === undefined
        ? { scoreBefore: { listening: r.listeningScore, reading: r.readingScore } } : {}),
    }]);
  }
}

if (arg("dump")) writeFileSync(arg("dump"), JSON.stringify(writes));
console.table(Object.fromEntries(Object.entries(stats).map(([k, s]) => [k, {
  results: s.results, "score up": s.up, "points up": s.plus, "score down": s.down, "points down": s.minus, "same score, keys updated": s.keys,
}])));

if (!APPLY) {
  console.log(`${writes.length} results would change. Nothing was written${has("apply") ? " (files were given instead of Firestore)" : "; add --apply"}.`);
} else {
  for (let i = 0; i < writes.length; i += 100) {
    const batch = db.batch();
    writes.slice(i, i + 100).forEach(([c, id, data]) => batch.update(db.collection(c).doc(id), { ...data, rescoredAt: new Date().toISOString() }));
    await batch.commit();
    process.stdout.write(`\r${Math.min(i + 100, writes.length)} / ${writes.length}`);
  }
  console.log("\ndone");
}
if (db) await db.terminate();
