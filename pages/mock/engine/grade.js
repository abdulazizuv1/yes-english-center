// ═══════════════════════════════════════════════════════════════════════
// Question engine — grade: one grading path for every canonical kind.
// Pure functions, no DOM — runnable in node.
//
// Answer keys: variants are separated by commas ("holiday, holidays") or
// slashes ("US/American"); a comma directly between digits (6,000) is a
// thousand separator, not a variant break; "(the) library" is right with
// and without the word in brackets.
//
// Typed answers are compared by what they say, not by how they are typed
// (canonical() below): case, spaces and hyphens (sea food = seafood),
// 1,000 = 1000, six = 6, 5 p.m. = 5pm, 4:30 = 4.30, 15th October =
// October 15, % = percent, £20 = 20, British = American spelling. What
// stays wrong, as in the real exam: a misspelt word, a missing or extra
// "s", a missing or extra word.
//
// After changing a rule here run mock-tests/scripts/test-grade.mjs.
// ═══════════════════════════════════════════════════════════════════════
import { questionIdsOf } from "./normalize.js?v=3.12";

export function splitAnswerVariants(key) {
  const parts = [];
  for (const seg of String(key).split(",")) {
    const prev = parts[parts.length - 1];
    if (prev !== undefined && /\d$/.test(prev) && /^\d/.test(seg)) {
      parts[parts.length - 1] = `${prev},${seg}`;
    } else {
      parts.push(seg);
    }
  }
  return parts.map((v) => v.trim()).filter(Boolean);
}

const clean = (s) => String(s ?? "").toLowerCase().trim();

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const NUMBER_WORD = new Map([...ONES.map((w, i) => [w, i]), ...TENS.map((w, i) => [w, (i + 2) * 10])]);
const COMPOUND = new RegExp(`\\b(${TENS.join("|")})[ -](${ONES.slice(1, 10).join("|")})\\b`, "g");

const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december";
const DAY_MONTH = new RegExp(`^(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTHS})((?: \\d{4})?)$`);
const MONTH_DAY = new RegExp(`^(${MONTHS}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?((?: \\d{4})?)$`);

// British → American, on both sides of the comparison
const OUR = /\b(arm|behavi|col|endeav|fav|flav|glam|harb|hon|hum|lab|neighb|od|parl|rig|rum|sav|savi|splend|tum|val|vap|vig)our/g;
const TRE = /\b((?:kilo|centi|milli)?(?:met|lit)|amphithea?t|cent|fib|lust|spect|theat|calib|somb)re(s|d)?\b/g;
const WORDS = new Map(Object.entries({
  grey: "gray", greys: "grays", programme: "program", programmes: "programs", defence: "defense", offence: "offense",
  licence: "license", practise: "practice", aluminium: "aluminum", mould: "mold", moulds: "molds", plough: "plow",
  tyre: "tire", tyres: "tires", jewellery: "jewelry", skilful: "skillful", catalogue: "catalog", catalogues: "catalogs",
  dialogue: "dialog", analogue: "analog", storey: "story", storeys: "stories", sceptical: "skeptical",
  fulfil: "fulfill", enrol: "enroll", enrolment: "enrollment", cosy: "cozy", pyjamas: "pajamas",
}));
// words that end in -ise on both sides of the Atlantic: "exercize" is a mistake
const ALWAYS_ISE = /^(advertis|advis|aris|chastis|compris|compromis|concis|devis|disguis|enterpris|excis|exercis|franchis|improvis|merchandis|nois|paradis|prais|precis|premis|promis|prais|rais|revis|supervis|surpris|televis|treatis|wis)/;
const DOUBLE_L = /\b(cancel|channel|counsel|dial|equal|fuel|jewel|label|level|marvel|model|panel|pedal|quarrel|rival|signal|total|travel|tunnel)l(ed|ing|er|ers)\b/;
const american = (word) => {
  if (WORDS.has(word)) return WORDS.get(word);
  const w = word.replace(OUR, "$1or").replace(TRE, "$1er$2").replace(DOUBLE_L, "$1$2");
  if (w.length < 7 || ALWAYS_ISE.test(w)) return w;
  return w.replace(/is(e|es|ed|er|ers|ing|ations?|able)$/, "iz$1").replace(/lys(e|es|ed|er|ers|ing)$/, "lyz$1");
};

/** What a typed answer says, whatever way it was typed. */
export function canonical(value) {
  let s = clean(value).normalize("NFKC")
    .replace(/[‘’‛`´]/g, "'").replace(/[“”]/g, '"').replace(/[‐‑‒–—−]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/\b([ap])\.? ?m\b\.?/g, "$1m")        // 5 p.m. → 5 pm
    .replace(/^[\s"'.,;:]+|[\s".,;:!?]+$/g, "")
    .replace(/(\d)(?:,| (?=\d{3}\b))(?=\d{3}(?!\d))/g, "$1") // 1,000 and 1 000 → 1000
    .replace(/(\d):(\d)/g, "$1.$2")
    .replace(/(\d),(\d)/g, "$1.$2")                // 4,5 → 4.5 (thousands are gone by now)
    .replace(/%/g, " percent").replace(/\bper cent\b/g, "percent")
    .replace(COMPOUND, (_, t, o) => String(NUMBER_WORD.get(t) + NUMBER_WORD.get(o)))
    .replace(/[a-z]+/g, (w) => (NUMBER_WORD.has(w) ? String(NUMBER_WORD.get(w)) : american(w)))
    .replace(/\s+/g, " ").trim();
  const d = s.match(DAY_MONTH);
  const m = d ? null : s.match(MONTH_DAY);
  if (d) s = `${Number(d[1])}/${d[2]}${d[3]}`;
  else if (m) s = `${Number(m[2])}/${m[1]}${m[3]}`;
  // spaces and hyphens do not count, except the hyphen of a range (10-12)
  return s.replace(/(\d) ?- ?(?=\d)/g, "$1~").replace(/[\s-]/g, "");
}

const CURRENCY = /[£$€]/g;

/** "15(th) May" → "15 May", "15th May" */
function withOptional(variant) {
  if (!/\([^()]*\)/.test(variant)) return [variant];
  return [variant.replace(/\([^()]*\)/g, ""), variant.replace(/[()]/g, "")];
}

/** Every way of writing one key entry that earns the mark. */
function acceptedForms(rawKey) {
  return splitAnswerVariants(rawKey)
    .flatMap((v) => (v.includes("/") ? [v, ...v.split("/")] : [v]))
    .flatMap(withOptional)
    .map((v) => v.trim())
    .filter(Boolean);
}

// One raw key entry (may itself hold comma/slash variants) vs the answer.
function keyMatches(user, rawKey) {
  const u = canonical(String(user).replace(/[()]/g, ""));
  if (u === "") return clean(user) === clean(rawKey);
  return acceptedForms(rawKey).some((form) => {
    const k = canonical(form);
    if (k === "") return false;
    if (k === u || clean(form) === clean(user)) return true;
    // £20 where the key says 20: the sign is usually printed beside the gap
    return !/[£$€]/.test(form) && /\d/.test(k) && u.replace(CURRENCY, "") === k;
  });
}

// answerKey: array of raw key strings. user: whatever the page stored.
export function textAnswerCorrect(user, answerKey) {
  if (!answerKey || answerKey.length === 0) return false;
  let u = user;
  if (Array.isArray(u)) u = u[0] ?? "";
  if (clean(u) === "") return false;
  return answerKey.some((k) => keyMatches(u, k));
}

const given = (v) => v !== undefined && v !== null && (typeof v === "string" ? v.trim() !== "" : Array.isArray(v) ? v.length > 0 : true);

// ── per-kind grading ──
// Returns rows: {id, expected: [raw keys], user, correct}
export function gradeItem(item, answers) {
  const get = (id) => answers?.[id];

  switch (item.kind) {
    case "gap":
      return [row(item.id, item.answerKey, get(item.id))];
    case "gap-group":
      return item.gaps.map((g) => row(g.id, g.answerKey, get(g.id)));
    case "choice":
      return [row(item.id, item.answerKey, get(item.id))];
    case "match":
      return [row(item.id, item.answerKey, get(item.id))];
    case "match-group":
      return item.rows.map((r) => row(r.id, r.answerKey, get(r.id)));
    case "map-labelling":
      return item.rows.map((r) => row(r.id, r.answerKey, get(r.id)));
    case "multi-select":
      return gradeMultiSelect(item, get);
    case "table": {
      const ids = questionIdsOf(item);
      return ids.map((id) => {
        const num = String(id).replace(/\D/g, "");
        return row(id, item.answerByNumber[num] || [], get(id));
      });
    }
    case "drag-inline":
      return item.slots.map((s) =>
        row(s.qId, s.correctId ? [s.correctId] : [], get(s.qId))
      );
    case "drag-slots": {
      if (item.storage === "per-slot") {
        return item.slots.map((s) =>
          row(s.qId, s.correctId ? [s.correctId] : [], get(s.qId))
        );
      }
      // grouped: one object {slotId: itemId} stored under the group id
      const stored = get(item.groupId);
      return item.slots.map((s) => {
        const user = stored && typeof stored === "object" ? stored[s.slotId] : undefined;
        return {
          id: `${item.groupId}:${s.slotId}`,
          expected: s.correctId ? [s.correctId] : [],
          user: user ?? null,
          correct: !!s.correctId && clean(user) === clean(s.correctId),
          answered: given(user),
        };
      });
    }
    default:
      return [];
  }
}

function row(id, answerKey, user) {
  return {
    id,
    expected: answerKey || [],
    user: user ?? null,
    correct: textAnswerCorrect(user, answerKey || []),
    answered: given(user),
  };
}

// "Choose two": the letters are right in any order, so each right letter is
// put beside its own key and the wrong ones take the places that are left.
// `answered` still follows the order the letters were stored in: shown during
// the test, the new order would give the right answers away.
function gradeMultiSelect(item, get) {
  const picked = item.subs.map((s) => get(s.id));
  const left = [...new Set(picked.filter(given))];
  const placed = item.subs.map((s) => {
    const i = left.findIndex((u) => textAnswerCorrect(u, s.answerKey));
    return i < 0 ? undefined : left.splice(i, 1)[0];
  });
  return item.subs.map((s, i) => ({
    ...row(s.id, s.answerKey, placed[i] ?? left.shift()),
    answered: given(picked[i]),
  }));
}

// Grade a whole list of canonical items.
export function gradeItems(items, answers) {
  const rows = [];
  items.forEach((item) => rows.push(...gradeItem(item, answers)));
  const correct = rows.filter((r) => r.correct).length;
  return { rows, correct, total: rows.length };
}
