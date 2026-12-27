// The landing page's free level test: its answer key and scoring. The page
// scores itself too (to show the level at once); the server scores again
// from the raw answers, so the level in the Telegram lead is the real one
// whatever a modified page claims. Keep in step with
// src/modules/level-test/questions.js.

// One key per version of the questions (TEST_VERSION there). An older one
// stays for visitors whose page still shows the older questions; a page that
// names no version is from before there were any, so it is the first.
const KEYS = {
  1: [
    "B", "B", "C", "B", "B", "B", "A",      // 1–7   grammar
    "A", "A", "B", "A", "A", "A", "A",      // 8–14  vocabulary
    "C", "T", "F", "T", "NG", "B",          // 15–20 reading
  ],
  2: [                                      // 27 December 2026
    "C", "A", "D", "B", "C", "D", "A",
    "D", "B", "C", "A", "D", "B", "C",
    "D", "T", "F", "T", "NG", "C",
  ],
};
const TOTAL = 20;

const keyOf = (version) => (Object.hasOwn(KEYS, version) ? KEYS[version] : KEYS[1]);

const PARTS = [
  { id: "grammar", from: 0, to: 7 },
  { id: "vocabulary", from: 7, to: 14 },
  { id: "reading", from: 14, to: 20 },
];

const CHOICES = (i) => (i >= 15 && i <= 18 ? ["T", "F", "NG"] : ["A", "B", "C", "D"]);

export const LEVELS = [
  { id: "A1", min: 0, name: "Beginner" },
  { id: "A2", min: 6, name: "Elementary" },
  { id: "B1", min: 10, name: "Intermediate" },
  { id: "B2", min: 14, name: "Upper-Intermediate" },
  { id: "C1", min: 18, name: "Advanced" },
];

/** Raw answers → null when malformed, else the clean array (null = skipped). */
export function cleanAnswers(value) {
  if (!Array.isArray(value) || value.length !== TOTAL) return null;
  const out = [];
  for (let i = 0; i < TOTAL; i++) {
    const a = value[i];
    if (a === null || a === "") { out.push(null); continue; }
    if (!CHOICES(i).includes(a)) return null;
    out.push(a);
  }
  return out;
}

export function scoreAnswers(answers, version) {
  const key = keyOf(version);
  const right = answers.map((a, i) => a === key[i]);
  const score = right.filter(Boolean).length;
  const level = [...LEVELS].reverse().find((l) => score >= l.min);
  const parts = Object.fromEntries(PARTS.map((p) => [
    p.id,
    { score: right.slice(p.from, p.to).filter(Boolean).length, total: p.to - p.from },
  ]));
  const answered = answers.filter((a) => a !== null).length;
  return { score, total: TOTAL, level, parts, answered };
}
