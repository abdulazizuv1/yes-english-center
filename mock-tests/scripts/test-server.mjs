// The server side of the mock tests (functions/mockTests.js), as examples:
// what a student is given, the PIN, marking and saving. No Firebase needed:
//   node mock-tests/scripts/test-server.mjs
import assert from "node:assert/strict";
import { fake, server, stats, Timestamp, withoutKeys } from "./lib/server.mjs";

const { handleTests, fullmockResult } = server;
const ali = { uid: "ali", email: "ali@example.com", role: "student" };
const bek = { uid: "bek", email: "bek@example.com", role: "student" };
const teacher = { uid: "t", email: "t@example.com", role: "teacher" };
const ask = async (who, body) => { const { status, body: out } = await handleTests(who, body); return { status, ...JSON.parse(JSON.stringify(out)) }; };

/* ── tests ── */
const passages = [{
  title: "One", text: "Words",
  questions: [
    { type: "gap-fill", question: "The ____ is red", answer: ["SECRETa, SECRETas"] },
    { type: "true-false-notgiven", question: "It is", answer: "TRUE" },
    { type: "question-group", groupType: "multi-select", text: "Choose two", options: [{ label: "A", text: "a" }, { label: "B", text: "b" }, { label: "C", text: "c" }], questions: [{ correctAnswer: "C" }, { answer: "A" }] },
    { type: "table", title: "T", columns: ["Year", "Event"], rows: [{ column: "1", event: "a ___q5___ b" }], answer: { q5: "SECRETt" } },
    { type: "drag_drop", inlineText: "x {0}", items: [{ id: "i1", text: "one" }, { id: "i2", text: "two" }], slots: [{ correctId: "i2" }] },
    { type: "map-labelling", imageUrl: "x", questions: [{ text: "Door", correctAnswer: "F" }, { text: "Gate", correctAnswer: "D" }] },
  ],
}];
const sections = [{
  title: "S", audioUrl: "a.mp3",
  content: [
    { type: "question", format: "gap-fill", questionId: "q1", text: "Name: ____", correctAnswer: "SECRETn" },
    { type: "question-group", text: "Choose two", options: { A: "a", B: "b", C: "c" }, correctAnswers: ["B", "C"] },
  ],
}];
const essays = [{ task1: { question: "Chart" }, task2: { question: "Essay" } }];
fake.put("readingTests", "test-1", { title: "R1", passages, createdBy: "admin@example.com" });
fake.put("readingTests", "test-2", { title: "R2", passages, accessPin: "123456" });
fake.put("listeningTests", "test-1", { title: "L1", parts: { sections } });
fake.put("writingTests", "test-9", { "test-9": { task1: { question: "Q" }, accessPin: 4321 } });
fake.put("fullmockTests", "test-1", { title: "F1", accessPin: "777777", stages: [{ id: "listening", sections }, { id: "reading", passages }, { id: "writing", tasks: essays }] });

/* ── what a student is given ── */
const open = await ask(ali, { action: "open", type: "reading", testId: "test-1" });
assert.equal(open.status, 200);
assert.ok(!/SECRET|admin@|"(C|A|F|D)","correct|correctId":"i2/.test(JSON.stringify(open.test)));
const q = open.test.passages[0].questions;
assert.equal(q[2].questions.length, 2);
assert.deepEqual(q[3].answer, { q5: "" });
assert.deepEqual([q[5].answerMode, q[5].options.map((o) => o.label)], ["labels", ["D", "F"]]);
const listening = await ask(ali, { action: "open", type: "listening", testId: "test-1" });
assert.deepEqual(listening.test.parts.sections[0].content[1].correctAnswers, ["", ""]);
assert.deepEqual(withoutKeys(withoutKeys(passages)), withoutKeys(passages));   // twice is the same as once
assert.deepEqual((await ask(ali, { action: "list", type: "reading" })).tests, [{ id: "test-1", title: "R1" }, { id: "test-2", title: "R2" }]);
const { types } = await ask(ali, { action: "types", tests: { reading: ["test-1", "gone"], fullmock: ["test-1"] } });
assert.deepEqual([types["reading:test-1"].reading.q1[0], types["reading:test-1"].reading.q4, types["reading:gone"]], ["gap", ["multi", 1, "q3"], {}]);
assert.equal(types["fullmock:test-1"].listening.q1[0], "gap");
for (const [body, status] of [
  [{ action: "open", type: "reading", testId: "nope" }, 404], [{ action: "open", type: "users", testId: "ali" }, 400],
  [{ action: "open", type: "constructor", testId: "x" }, 400], [{ action: "open", type: "reading", testId: "a/b" }, 400],
  [{ action: "toString" }, 400], [{}, 400], [null, 400], [{ action: "list", type: "users" }, 400],
  [{ action: "submit", type: "writing", testId: "test-9", attemptId: "test-9-xxxx" }, 400],
]) assert.equal((await ask(ali, body)).status, status, JSON.stringify(body));

/* ── marking and saving ── */
const answers = { q1: "secretAS ", q2: "TRUE", q3: "A", q4: "C", q5: "SECRETt", q6: "i2", q7: "F", q8: "A", evil: { a: 1 }, __proto__: "x" };
const send = { action: "submit", type: "reading", testId: "test-1", attemptId: "test-1-ali-abc-1", timeSpent: 1200.4, answers, score: 40, correctAnswers: { q8: ["a"] }, userId: "bek" };
assert.deepEqual(await ask(ali, send), { status: 200, id: "test-1-ali-abc-1", score: 7, total: 8 });
const saved = fake.read("resultsReading", "test-1-ali-abc-1");
assert.deepEqual([saved.userId, saved.name, saved.score, saved.total, saved.timeSpent, saved.mode], ["ali", "ali@example.com", 7, 8, 1200, undefined]);
assert.deepEqual([saved.answers.q1, saved.correctAnswers.q1, saved.answers.q8], ["secretas", ["secreta, secretas"], "a"]);
assert.equal(typeof saved.createdAt.toMillis(), "number");
// the same sitting again: the first result stands; someone else's id is refused
assert.deepEqual(await ask(ali, { ...send, answers: {} }), { status: 200, id: "test-1-ali-abc-1", score: 7, total: 8 });
assert.equal((await ask(bek, send)).status, 409);
const twice = await Promise.all([1, 2].map(() => ask(bek, { ...send, attemptId: "test-1-bek-abc-1", mode: "analyse" })));
assert.deepEqual(twice.map((r) => [r.status, r.score]), [[200, 7], [200, 7]]);
assert.equal(fake.read("resultsReading", "test-1-bek-abc-1").mode, "analyse");
assert.equal((await ask(ali, { ...send, attemptId: "../x/yyyyyy" })).status, 400);
for (const bad of [null, [], "x", { q1: { a: null } }]) assert.equal((await ask(ali, { ...send, attemptId: `test-1-ali-bad-${JSON.stringify(bad).replace(/\W/g, "_")}`, answers: bad })).score, 0);
const L = await ask(ali, { action: "submit", type: "listening", testId: "test-1", attemptId: "test-1-ali-abc-2", answers: { q1: "SECRETn", q2: "C", q3: "B" } });
assert.deepEqual([L.score, L.total, fake.read("resultsListening", "test-1-ali-abc-2").percentage], [3, 3, 100]);

/* ── the PIN ── */
const locked = { action: "open", type: "reading", testId: "test-2" };
assert.deepEqual(await ask(ali, locked), { status: 200, pinNeeded: true, title: "R2" });
const send2 = { ...send, testId: "test-2", attemptId: "test-2-ali-abc-1" };
assert.equal((await ask(ali, send2)).error, "pin-needed");             // no answers for a test that was never opened
assert.deepEqual(await ask(ali, { ...locked, pin: "111111" }), { status: 403, error: "pin" });
assert.ok((await ask(ali, { ...locked, pin: " 123456 " })).test);
assert.equal((await ask(ali, send2)).score, 7);
assert.equal((await ask(bek, { ...send2, attemptId: "test-2-bek-abc-1", pin: "123456" })).score, 7);
assert.equal((await ask(ali, { action: "open", type: "writing", testId: "test-9" })).pinNeeded, true);
const task = await ask(ali, { action: "open", type: "writing", testId: "test-9", pin: "4321" });
assert.deepEqual(task.test, { "test-9": { task1: { question: "Q" } } });
for (let i = 0; i < 9; i++) await ask(ali, { ...locked, pin: String(i) });
assert.equal((await ask(ali, { ...locked, pin: "123456" })).error, "pin-limit");   // ten wrong ones
assert.ok((await ask(teacher, { ...locked, pin: "123456" })).test);                 // only for that account

/* ── the review of a result ── */
const review = { action: "review", type: "listening", resultId: "test-1-ali-abc-2" };
assert.equal((await ask(ali, review)).test.parts.sections[0].content[0].correctAnswer, "SECRETn");
assert.equal((await ask(teacher, review)).status, 200);
assert.equal((await ask(bek, review)).status, 403);

/* ── the full mock ── */
await ask(bek, { action: "open", type: "fullmock", testId: "test-1", pin: "777777" });
const mock = {
  action: "submit", type: "fullmock", testId: "test-1", attemptId: "test-1-bek-abc-9",
  listening: { answers: { q1: "SECRETn", q2: "A" }, timeSpent: 1800 },
  reading: { answers: { reading_q2: "true", q1: "SECRETa" }, timeSpent: 3600 },   // both ways of naming them
  writing: { task1: "one two three", task2: "" },
};
assert.deepEqual(await ask(bek, mock), { status: 200, id: mock.attemptId, score: 3, total: 11, listeningScore: 1, readingScore: 2 });
const full = fake.read("resultFullmock", mock.attemptId);
assert.deepEqual([full.email, full.testTitle, full.listeningTotal, full.readingTotal, full.readingAnswers.reading_q2, full.readingCorrectAnswers.reading_q2, full.task1WordCount, full.totalWritingWords, full.overallPercentage],
  ["bek@example.com", "F1", 3, 8, "true", ["true"], 3, 3, 27]);
assert.equal((await fullmockResult("bek", { resultId: mock.attemptId })).totalScore, 3);
assert.equal(await fullmockResult("ali", { resultId: mock.attemptId }), null);
assert.equal((await fullmockResult("bek", { testId: "test-1" })).totalScore, 3);      // pages from before the update

/* ── the level behind the study plan ── */
const day = (n) => Timestamp.fromMillis(Date.UTC(2026, 11, n));
const sitting = (n, score, more = {}) => ({ id: `r${n}`, type: "reading", testId: `test-${n}`, score, total: 40, createdAt: day(n), answers: { q1: "a", q20: "a", q35: "a" }, ...more });
const s = stats.statsOf([
  sitting(1, 20), sitting(2, 30), sitting(3, 30), sitting(4, 30),
  sitting(5, 40, { mode: "analyse" }),                             // practice
  sitting(6, 5, { answers: { q1: "a", q20: "", q35: "" } }),       // one passage only
  sitting(7, 0, { answers: { q1: "", q20: "", q35: "" } }),        // handed in empty
  { id: "w1", type: "writing", testId: "test-3", totalWordCount: 400, submittedAt: day(3) },
], [{ submissionId: "w1", feedback: { task1: { TA: 6, CC: 6, LR: 6, GRA: 6 }, task2: { TR: 7, CC: 7, LR: 7, GRA: 7 } } }]);
assert.deepEqual(s.skillStats.reading, { testsTaken: 6, avgBand: 7, mocksCounted: 3 });
assert.deepEqual(s.skillStats.writing, { testsTaken: 1, avgBand: 6.5, mocksCounted: 1 });
assert.deepEqual(s.skillStats.listening, { testsTaken: 0, avgBand: null, mocksCounted: 0 });
assert.deepEqual([s.taken.reading.has("test-5"), s.taken.reading.has("test-7")], [true, false]);

console.log("functions/mockTests.js: all examples pass");
