// The bands of an AI-marked writing test. The model judges the four criteria;
// the arithmetic is done here, because a model now and then rounds 7.25 to 7.5
// whatever its instructions say. Keep in step with pages/ai-feedback/aiFeedback.js
// and pages/dashboard/src/hooks/useResults.js, which re-count feedback saved
// before this file existed.

const CRITERIA = {
  task1: ["TA", "CC", "LR", "GRA"],
  task2: ["TR", "CC", "LR", "GRA"],
};

/** Average of the four criteria, rounded DOWN to a half band; null if one is missing. */
export function taskBand(task, keys) {
  const marks = keys.map((key) => task?.[key]);
  if (!marks.every((m) => typeof m === "number" && m >= 0 && m <= 9)) return null;
  return Math.floor((marks.reduce((a, b) => a + b, 0) / marks.length) * 2) / 2;
}

/** Task 2 counts double; rounded to the nearest half band. */
export function overallBand(task1, task2) {
  return Math.round(((task1 + task2 * 2) / 3) * 2) / 2;
}

/** The feedback with its task scores and overall counted from the criteria. */
export function withCountedBands(feedback) {
  const out = { ...feedback };
  for (const [id, keys] of Object.entries(CRITERIA)) {
    const band = taskBand(out[id], keys);
    if (band !== null) out[id] = { ...out[id], score: band };
  }
  const [one, two] = [out.task1?.score, out.task2?.score];
  if (typeof one === "number" && typeof two === "number") out.overall = overallBand(one, two);
  return out;
}
