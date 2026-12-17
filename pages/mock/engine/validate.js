// ═══════════════════════════════════════════════════════════════════════
// Question engine — VALIDATE: is this test fit for a student to sit?
//
// The admin tools run it before every save, and
// mock-tests/scripts/check-tests.mjs runs it over every saved test. It
// reads the test through the same numbering, normaliser and grader the
// test pages use, so what passes here is what the student gets.
//
//   checkReading(passages)      → { errors, warnings, total }
//   checkListening(sections)    → the same; audio is checked separately
//   checkAudio(sections)        → warnings
//   checkTest(collection, data) → a whole Firestore document
//   allowSave(report)           → the tools' dialog: false stops the save
//   reportHTML(report)          → the same list for the tools' preview
//
// An error is a question nobody can get right, or one that would vanish.
// A warning may be meant (a short practice test), so the admin decides.
// ═══════════════════════════════════════════════════════════════════════
import { canonical, gradeItem, splitAnswerVariants, textAnswerCorrect } from "./grade.js?v=3.12";
import { normalizeListeningItem } from "./normalize.js?v=3.12";
import { numberQuestions, buildItems } from "../reading/components/questions.js?v=3.12";
import { buildParts } from "../listening/components/questions.js?v=3.12";

const plain = (h) => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const copy = (v) => JSON.parse(JSON.stringify(v ?? null));
const num = (id) => Number(String(id ?? "").replace(/\D/g, ""));
const short = (s, n = 60) => (plain(s).length > n ? `${plain(s).slice(0, n)}…` : plain(s));

const NON_LATIN = /[^\t\n\r -ɏ‐-…€£]/;
const LABEL = /^([A-Z]|[ivx]{1,5}|[IVX]{1,5}|\d{1,2}|TRUE|FALSE|YES|NO|NOT GIVEN)$/;
const READING_TYPES = new Set([
  "gap-fill", "text-question", "true-false-notgiven", "yes-no-notgiven", "multiple-choice",
  "paragraph-matching", "match-person", "match-purpose", "table", "question-group", "drag_drop", "map-labelling",
]);

const report = () => ({ errors: [], warnings: [], total: 0 });
const merge = (...rs) => ({
  errors: rs.flatMap((r) => r.errors), warnings: rs.flatMap((r) => r.warnings), total: rs.reduce((n, r) => n + r.total, 0),
});

/* ── one answer key ── */

function checkTyped(say, warn, key, wordLimit) {
  const text = key.join(", ");
  if (NON_LATIN.test(text)) say(`the answer "${text}" has a letter that is not English (often a Russian а, с, е, о). Type it again on an English keyboard.`);
  if (/[a-z]{2}\.\s+[a-z]|[;|]/i.test(text)) say(`put a comma between the variants of "${text}".`);
  const variants = key.flatMap(splitAnswerVariants);
  if (!variants.every((v) => v.split("/").some((x) => textAnswerCorrect(x, key)))) say(`no student can match the answer "${text}".`);
  const words = Math.min(...variants.flatMap((v) => v.split("/")).map((v) => v.trim().split(/\s+/).length));
  if (wordLimit && words > wordLimit) warn(`the answer "${text}" is longer than its word limit (${wordLimit}).`);
}

function checkOptions(say, options, { needText }) {
  if (!options.length) { say("there are no options to choose from."); return; }
  const labels = options.map((o) => o.label);
  const bad = labels.filter((l) => !LABEL.test(l));
  if (bad.length) say(`an option letter must be just A or iv, typed on an English keyboard. Wrong: ${bad.map((l) => `"${short(l, 20)}"`).join(", ")}.`);
  labels.filter((l, i) => labels.indexOf(l) !== i).forEach((l) => say(`the option ${l} is there twice.`));
  const empty = options.filter((o) => !plain(o.text)).map((o) => short(o.label, 20));
  if (needText && empty.length) say(`the option ${empty.join(", ")} has no text.`);
  const texts = options.map((o) => plain(o.text).toLowerCase());
  options.forEach((o, i) => {
    const before = texts[i] ? texts.indexOf(texts[i]) : i;
    if (before < i) say(`the options ${options[before].label} and ${o.label} say the same thing.`);
  });
}

/** "Label the map below" with nothing below: the students answer blind. */
function checkPicture(section, place, out) {
  const raw = JSON.stringify(section ?? null, (k, v) => (k === "parentGroup" ? undefined : v));
  if (/label the (map|plan|diagram)/i.test(raw) && !/<img|"imageUrl":"http/i.test(raw)) {
    out.warnings.push(`${place}: the task says "Label the map", but there is no picture.`);
  }
}

const among = (key, options) => key.every((k) => options.some((o) => o.label.toLowerCase() === String(k).trim().toLowerCase()));

/* ── one block of questions ── */

function checkItem(item, place, out, passageText) {
  if (item.kind === "content") return [];
  const rows = gradeItem(item, {});
  const at = (id) => `${place}, question ${num(id)}`;
  const first = rows[0] ? at(rows[0].id) : place;
  const sayAt = (where) => (msg) => out.errors.push(`${where}: ${msg}`);
  const warnAt = (where) => (msg) => out.warnings.push(`${where}: ${msg}`);

  const typed = item.kind === "gap" || item.kind === "gap-group" || item.kind === "table" ||
    (item.kind === "map-labelling" && item.answerMode === "gap");

  if (["match", "match-group", "multi-select"].includes(item.kind) || item.style === "mc") {
    checkOptions(sayAt(first), item.options, { needText: item.kind === "multi-select" || item.style === "mc" });
  }
  if (item.kind === "map-labelling") {
    if (!item.imageUrl) sayAt(first)("the map has no image.");
    if (!typed) checkOptions(sayAt(first), item.options, { needText: false });
  }
  if (item.kind === "table") {
    const asked = new Set(rows.map((r) => num(r.id)));
    if (!asked.size) sayAt(place)("the table has no gaps, so its questions are not shown at all.");
    const lost = Object.keys(item.answerByNumber).map(Number).filter((n) => !asked.has(n));
    if (asked.size && lost.length) sayAt(place)(`the table has answers for ${lost.join(", ")} but no such gaps.`);
  }
  if (item.kind === "drag-inline") {
    const gaps = (item.inlineText.match(/\{\d+\}/g) || []).length;
    if (gaps !== item.slots.length) sayAt(first)(`the text has ${gaps} gaps but ${item.slots.length} right cards.`);
  }
  if (item.kind.startsWith("drag")) {
    const ids = item.items.map((i) => i.id);
    if (new Set(ids).size !== ids.length) sayAt(first)("two cards have the same letter.");
  }
  if (item.kind === "multi-select") {
    const keys = rows.map((r) => r.expected.join().toUpperCase());
    if (new Set(keys).size !== keys.length) sayAt(first)(`the right letters repeat (${keys.join(", ")}).`);
    if (keys.length >= item.options.length) sayAt(first)("every option is right, so there is nothing to choose.");
  }

  rows.forEach((r) => {
    const say = sayAt(at(r.id));
    const warn = warnAt(at(r.id));
    const key = r.expected.map(String).filter((k) => k.trim());
    if (!key.length) { say("it has no right answer."); return; }
    if (typed) {
      const gap = item.gaps?.find((g) => g.id === r.id);
      checkTyped(say, warn, key, gap?.wordLimit ?? item.wordLimit);
      if (key.every((k) => /^(true|false|yes|no|not given)$/i.test(k.trim()))) {
        warn(`the answer is ${key[0]}, but the student has to type it. Make it a TRUE / FALSE / NOT GIVEN question.`);
      }
      if (passageText) {
        const forms = key.flatMap(splitAnswerVariants).flatMap((v) => [v, ...v.split("/")]).map(canonical).filter(Boolean);
        // a single letter is a matching task typed into a gap
        if (!forms.some((f) => /^([a-z]|[ivx]+)$/.test(f) || passageText.includes(f))) {
          warn(`the answer "${key.join(", ")}" is not in the passage. Check the word and its spelling.`);
        }
      }
    } else if (item.kind.startsWith("drag")) {
      if (!item.items.some((i) => i.id === key[0])) say(`the right card ${key[0]} is not in the list.`);
    } else if (item.options?.length && !among(key, item.options)) {
      say(`the right answer "${key.join(", ")}" is not one of the options (${item.options.map((o) => short(o.label, 12)).join(", ")}).`);
    }
  });

  if (item.style === "mc" || item.style === "tfng" || item.style === "ynng" || item.kind === "match") {
    if (!plain(item.text)) sayAt(first)("the question has no text.");
  }
  if (item.kind === "match-group") {
    item.rows.forEach((r) => { if (!plain(r.text)) sayAt(at(r.id))("the question has no text."); });
  }
  return rows;
}

/** The same statement twice in one test, with two different answers. */
function checkRepeats(list, out) {
  const seen = new Map();
  list.forEach(({ item, place }) => {
    if (item.kind !== "choice") return;
    const text = plain(item.text).toLowerCase();
    if (text.length < 15) return;
    const before = seen.get(text);
    const id = num(item.id);
    if (before && before.options === JSON.stringify(item.options)) {
      out.errors.push(`${place}, question ${id}: this is the same question as ${before.id}.`);
    } else if (!before) seen.set(text, { id, options: JSON.stringify(item.options) });
  });
}

function checkNumbers(ids, out) {
  const seen = new Set();
  ids.map(num).forEach((n) => {
    if (seen.has(n)) out.errors.push(`Question ${n} is there twice.`);
    seen.add(n);
  });
  const last = Math.max(0, ...seen);
  const missing = Array.from({ length: last }, (_, i) => i + 1).filter((n) => !seen.has(n));
  if (missing.length) out.errors.push(`There is no question ${missing.join(", ")}.`);
  out.total = ids.length;
  if (ids.length !== 40) out.warnings.push(`The test has ${ids.length} questions; a full IELTS test has 40.`);
}

/* ── whole parts ── */

export function checkReading(passages) {
  const out = report();
  const data = copy(passages) || [];
  if (data.length !== 3) out.warnings.push(`The test has ${data.length} ${data.length === 1 ? "passage" : "passages"}; a full IELTS test has 3.`);
  data.forEach((p, i) => (p.questions || []).forEach((q) => {
    if (!READING_TYPES.has(q.type)) out.errors.push(`Passage ${i + 1}: a question of the unknown type "${q.type}" would not be shown.`);
  }));
  numberQuestions(data);
  data.forEach((p, i) => checkPicture(p.questions, `Passage ${i + 1}`, out));
  const list = [];
  const ids = [];
  buildItems(data).forEach((items, i) => {
    const place = `Passage ${i + 1}`;
    const text = plain(data[i].text);
    if (text.length < 1500) out.warnings.push(`${place}: the text is very short (${text.length} characters).`);
    // canonical() works on an answer, so the text goes through it word group by word group
    const searchable = text.split(/(?<=[.!?;:])\s+/).map(canonical).join("") + canonical(`${data[i].title || ""}`);
    items.forEach((item) => {
      list.push({ item, place });
      checkItem(item, place, out, searchable).forEach((r) => ids.push(r.id));
    });
  });
  checkRepeats(list, out);
  checkNumbers(ids, out);
  return out;
}

export function checkListening(sections) {
  const out = report();
  const data = copy(sections) || [];
  if (data.length !== 4) out.warnings.push(`The test has ${data.length} ${data.length === 1 ? "part" : "parts"}; a full IELTS test has 4.`);
  data.forEach((s, i) => (s.content || []).forEach((item) => {
    if (!normalizeListeningItem(item)) out.errors.push(`Part ${i + 1}: a question of the unknown type "${item?.type}" would not be shown.`);
  }));
  data.forEach((s, i) => checkPicture(s.content, `Part ${i + 1}`, out));
  const list = [];
  const ids = [];
  buildParts(data).items.forEach((items, i) => items.forEach((item) => {
    list.push({ item, place: `Part ${i + 1}` });
    checkItem(item, `Part ${i + 1}`, out).forEach((r) => ids.push(r.id));
  }));
  checkRepeats(list, out);
  checkNumbers(ids, out);
  return out;
}

export function checkAudio(sections) {
  const missing = (sections || []).map((s, i) => (s.audioUrl ? 0 : i + 1)).filter(Boolean);
  const out = report();
  if (missing.length) out.warnings.push(`Part ${missing.join(", ")} has no recording.`);
  return out;
}

/** A whole document as it is (or is about to be) saved. */
export function checkTest(collection, data) {
  const prefix = (name, r) => ({
    ...r, errors: r.errors.map((m) => `${name}. ${m}`), warnings: r.warnings.map((m) => `${name}. ${m}`),
  });
  if (collection === "readingTests") return checkReading(data.passages);
  if (collection === "listeningTests") return merge(checkListening(data.parts?.sections), checkAudio(data.parts?.sections));
  if (collection === "fullmockTests") {
    const stage = (id) => (data.stages || []).find((s) => s.id === id) || {};
    const l = stage("listening");
    return merge(
      prefix("Listening", merge(checkListening(l.sections), l.audioUrl ? report() : checkAudio(l.sections))),
      prefix("Reading", checkReading(stage("reading").passages)),
    );
  }
  return report();
}

/* ── the admin tools ── */

const listed = (lines, max = 12) =>
  lines.slice(0, max).map((l) => `• ${l}`).join("\n") + (lines.length > max ? `\n…and ${lines.length - max} more.` : "");

/** Shows what is wrong. False: do not save. */
export function allowSave({ errors, warnings }) {
  if (errors.length) {
    alert(`This test was not saved. Students could not answer these questions correctly:\n\n${listed(errors)}`);
    return false;
  }
  return !warnings.length || confirm(`Please check before saving:\n\n${listed(warnings)}\n\nSave anyway?`);
}

export function reportHTML({ errors, warnings }) {
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const block = (title, lines, colour) => (lines.length
    ? `<div class="preview-section"><h4 style="color:${colour}">${title}</h4><ul style="margin:0;padding-left:1.2em">${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></div>`
    : "");
  return block("Must be fixed before saving", errors, "#b91c1c") + block("Please check", warnings, "#92400e")
    || `<p style="color:#15803d">Every question has an answer a student can give.</p>`;
}
