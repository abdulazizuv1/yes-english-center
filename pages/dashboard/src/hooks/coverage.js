/* How much of a test was really done, read from the saved answers alone.

   Many sittings are one passage of a reading test, and some are opened and
   handed in empty. A band is only honest for a whole test, so everywhere:
   - no answers at all: not counted anywhere;
   - some passages/parts untouched: listed as practice of those parts, no band;
   - at least one answer in every part: a full test, with a band. */

// The usual split of the 40 questions. Passages differ by a question or so
// between tests, which never changes whether a passage was touched at all.
const PART_ENDS = { listening: [10, 20, 30, 40], reading: [13, 26, 40] };
export const PART_COUNT = { listening: 4, reading: 3 };
export const PART_NAME = { listening: 'part', reading: 'passage' };

export const isBlank = (v) =>
    v === null || v === undefined
    || (Array.isArray(v) ? v.every(isBlank)
        : typeof v === 'object' ? Object.values(v).every(isBlank)
            : ['', 'null', 'undefined'].includes(String(v).trim()));

/** "q7" → 7, "reading_q12" → 12, "q14_15" → 14 */
export const questionNumber = (id) => Number(String(id).match(/\d+/)?.[0] || 0);

export function partOf(skill, number) {
    const ends = PART_ENDS[skill];
    const i = ends.findIndex((end) => number <= end);
    return i < 0 ? ends.length : i + 1;
}

/** The listening and reading sittings inside one result (a full mock has both). */
export function sittingsOf(r) {
    if (r.type === 'fullmock') {
        return ['listening', 'reading']
            .filter((s) => typeof r[`${s}Score`] === 'number')
            .map((s) => ({
                skill: s, score: r[`${s}Score`], total: r[`${s}Total`] || 40,
                answers: r[`${s}Answers`], correctAnswers: r[`${s}CorrectAnswers`], seconds: r[`${s}TimeSpent`] || 0,
            }));
    }
    if (r.type !== 'listening' && r.type !== 'reading') return [];
    return [{
        skill: r.type, score: r.score || 0, total: r.total || 40,
        answers: r.answers, correctAnswers: r.correctAnswers, seconds: secondsOf(r),
    }];
}

/** { answered, parts: [1, 3], of: 3, questions, complete, blank } */
export function coverageOf({ skill, score, answers, total }) {
    const of = PART_COUNT[skill];
    const ids = Object.keys(answers || {});
    // a few old results kept only the score
    if (!ids.length) return { answered: score > 0 ? total : 0, parts: [], of, questions: total, complete: score > 0, blank: !(score > 0) };
    const given = ids.filter((id) => !isBlank(answers[id]));
    const parts = [...new Set(given.map((id) => partOf(skill, questionNumber(id))))].sort();
    return {
        answered: given.length,
        parts, of,
        questions: ids.filter((id) => parts.includes(partOf(skill, questionNumber(id)))).length,
        complete: parts.length >= of,
        blank: given.length === 0,
    };
}

/** Words written, or null when an old record does not say. */
function wordsOf(r) {
    const known = [r.totalWordCount, r.totalWritingWords].find((n) => typeof n === 'number');
    return known ?? null;
}

/** True when the student handed in nothing at all. */
export function isEmptyResult(r) {
    if (r.type === 'writing') return wordsOf(r) === 0;
    const sittings = sittingsOf(r);
    if (r.type === 'fullmock') return !(wordsOf(r) > 0) && sittings.every((s) => coverageOf(s).blank);
    return sittings.length > 0 && coverageOf(sittings[0]).blank;
}

/* Seconds spent on a sitting. Results carry `timeSpent` since December 2026;
   for older mocks the attempt id holds the moment the test was opened, which
   is good to a minute or so. Older analyse sittings have no honest time (the
   page could stay closed for days), so they have none. */
const LIMIT = { reading: 62 * 60, listening: 45 * 60 };
export function secondsOf(r) {
    if (r.timeSpent > 0) return r.timeSpent;
    if (r.mode === 'analyse' || !LIMIT[r.type]) return 0;
    const stamp = String(r.id || '').match(/-([a-z0-9]{8})-[a-z0-9]{1,6}$/);
    const end = r.createdAt?.toMillis?.() ?? r.createdAt?.toDate?.().getTime();
    if (!stamp || !end) return 0;
    const seconds = Math.round((end - parseInt(stamp[1], 36)) / 1000);
    return seconds >= 180 && seconds <= LIMIT[r.type] ? seconds : 0;
}
