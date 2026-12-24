// The test as a student may have it: without the answers and the PIN.
//
// The server sends every test through here (functions/mockTests.js), and a
// test page uses it on copies that older versions of the site kept on this
// computer with the answers inside. The shape stays exactly as it was, only
// the values are emptied: the numbers of the questions, the size of a
// "choose two" and the type of a map question are read from the shape.
import { normalizeMapLabelling } from "./normalize.js?v=3.13";

const ANSWER = new Set(["answer", "answers", "correctAnswer", "correct", "correctId", "explanation"]);
const PRIVATE = new Set(["accessPin", "createdBy", "updatedBy", "createdAt", "updatedAt"]);

const emptied = (v) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).map((k) => [k, ""]))   // a table: { q37: "" }
    : "";

export function withoutKeys(value) {
  if (Array.isArray(value)) return value.map(withoutKeys);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, v] of Object.entries(value)) {
    if (PRIVATE.has(key)) continue;
    if (key === "correctAnswers") out[key] = Array.isArray(v) ? v.map(() => "") : emptied(v); // one per question
    else if (ANSWER.has(key)) out[key] = emptied(v);
    else out[key] = withoutKeys(v);
  }
  if (value.type === "map-labelling") {
    // older maps say neither how they are answered nor which letters there
    // are: both were worked out from the answers, so they are written down
    const map = normalizeMapLabelling(value);
    out.answerMode = map.answerMode;
    if (map.answerMode === "labels" && !map.options.length) {
      const letters = [...new Set(map.rows.flatMap((r) => r.answerKey))].sort();
      out.options = letters.map((label) => ({ label, text: "" }));
    }
  }
  return out;
}
