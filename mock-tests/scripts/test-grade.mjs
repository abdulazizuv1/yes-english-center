// The rules of pages/mock/engine/grade.js, as examples. No Firebase needed:
//   node mock-tests/scripts/test-grade.mjs
import assert from "node:assert/strict";

const engine = (f) => import(new URL(`../../pages/mock/engine/${f}`, import.meta.url));
const { textAnswerCorrect, gradeItem, gradeItems, splitAnswerVariants } = await engine("grade.js");
const { normalizeReadingQuestions, questionIdsOf } = await engine("normalize.js");

const right = [
  // the key, then answers that earn the mark
  ["holiday, holidays", "Holidays", " holiday "],
  ["seafood", "sea food", "sea-food", "SEAFOOD"],
  ["cost-effective", "cost effective", "cost–effective"],
  ["1000 kg", "1,000 kg", "1000kg", "1 000 kg"],
  ["2500", "2,500", "2 500"],
  ["14,000, 14000", "14000", "14,000"],
  ["SIX", "6", "six"],
  ["6", "six"],
  ["35, thirty five", "35", "thirty-five", "thirty five"],
  ["OCTOBER 15", "15 October", "15th october", "October 15th", "the 15th of October"],
  ["5:00, 5 P.M", "5 pm", "5 p.m.", "5pm", "5.00"],
  ["11.15/11:15", "11:15", "11.15"],
  ["4.5", "4,5"],
  ["25%", "25 %", "25 percent", "25 per cent"],
  ["21.50", "£21.50"],
  ["labour", "labor"], ["COLOR", "colour"], ["theatre/theater", "theater"], ["fertiliser", "fertilizer"],
  ["colonization", "colonisation"], ["behaviour", "behavior"], ["travelling", "traveling"],
  ["15(th) May / May 15(th)", "15 May", "15th May", "May 15th", "May 15(th)"],
  ["(the) library", "library", "the library"],
  ["30–40 minutes", "30-40 minutes", "30 - 40 minutes"],
  ["children's", "children’s"],
  ["sustainability", "sustainability."],
  ["NOT GIVEN", "not given"], ["B", "b"], ["iv", "iv"],
  ["disease/hyper disease", "hyper disease", "disease"],
];
const wrong = [
  ["river", "rivers"], ["engines", "engine"], ["library", "the library"], ["library", "libary"],
  ["exercise", "exercize"], ["filling", "filing"], ["smaller", "smaler"], ["four", "for"],
  ["15", "50"], ["1000", "100"], ["4.5", "45"], ["10-12", "1012"], ["4.30", "430"],
  ["15 October", "16 October"], ["15 October", "15 November"], ["£20", "$20"], ["25%", "25"],
  ["TRUE", "FALSE"], ["A", "B"], ["iv", "vi"], ["seafood", ""], ["seafood", null], ["B", "8"],
];
for (const [key, ...answers] of right) for (const a of answers) assert.ok(textAnswerCorrect(a, [key]), `"${a}" should be right for "${key}"`);
for (const [key, a] of wrong) assert.ok(!textAnswerCorrect(a, [key]), `"${a}" should be wrong for "${key}"`);
assert.deepEqual(splitAnswerVariants("6,000, 6000"), ["6,000", "6000"]);
assert.equal(textAnswerCorrect("a", []), false);

// "Choose two": any order, and nothing given away while the test is on
const multi = { kind: "multi-select", subs: [{ id: "q1", answerKey: ["D"] }, { id: "q2", answerKey: ["B"] }], options: [] };
const score = (answers) => gradeItem(multi, answers).filter((r) => r.correct).length;
assert.equal(score({ q1: "B", q2: "D" }), 2);
assert.equal(score({ q1: "D", q2: "B" }), 2);
assert.equal(score({ q1: "B", q2: "E" }), 1);
assert.equal(score({ q1: "A", q2: "E" }), 0);
assert.equal(score({ q1: "B", q2: "B" }), 1);
assert.equal(score({}), 0);
const half = gradeItem(multi, { q1: "B" });
assert.deepEqual(half.map((r) => [r.user, r.correct, r.answered]), [[null, false, true], ["B", true, false]]);
// marking the saved rows again gives the same marks
const saved = Object.fromEntries(gradeItem(multi, { q1: "B", q2: "D" }).map((r) => [r.id, r.user]));
assert.ok(textAnswerCorrect(saved.q1, ["D"]) && textAnswerCorrect(saved.q2, ["B"]));

// a reading "question-group" of matching rows keeps its sentences
const [group] = normalizeReadingQuestions([{
  type: "question-group", groupType: "matching", options: { A: "one", B: "two" },
  questions: [{ qId: "q37", text: "First", correctAnswer: "B" }, { qId: "q38", text: "Second", correctAnswer: "A" }],
}]);
assert.equal(group.kind, "match-group");
assert.deepEqual(questionIdsOf(group), ["q37", "q38"]);
assert.equal(gradeItems([group], { q37: "B", q38: "B" }).correct, 1);

console.log("grade.js: all examples pass");
