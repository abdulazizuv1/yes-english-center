/* What a student's results say about their level. Pure functions, no Firebase:
   Home, My Progress and the test lists all read the same numbers from here.

   Only exam conditions count towards a level:
   - Listening and Reading: mock sittings and the two parts of a full mock.
     Analyse mode (no clock, pause and rewind) is practice and is kept apart.
   - Writing: the AI check's overall band (a test that was not checked has none).
   A band needs a whole test: a sitting with a passage or part left untouched
   is practice of the rest of it, and one with no answers at all is not counted
   anywhere (see coverage.js). */
import { coverageOf, isEmptyResult, sittingsOf } from './coverage.js';

export const SKILLS = ['listening', 'reading', 'writing'];
export const SKILL_NAMES = { listening: 'Listening', reading: 'Reading', writing: 'Writing', fullmock: 'Full Mock' };

/** A level is the average of this many latest exam results. */
export const LEVEL_WINDOW = 3;

/* Correct answers (of 40) to band. Listening and Reading differ; keep in step
   with convertToIELTS in pages/mock/result.js and listening/resultListening.js. */
const TABLES = {
    listening: [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4]],
    reading: [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4]],
};

export function convertToIELTS(score, total, type) {
    const table = TABLES[type];
    if (!table) return null;
    const n = Math.round((score / (total || 40)) * 40);
    return table.find(([min]) => n >= min)?.[1] ?? 3.5;
}

/** Nearest half band, quarters up: 6.25 → 6.5, 6.75 → 7.0 (the IELTS rule). */
export const roundBand = (x) => Math.round(x * 2) / 2;

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

/** When a result was handed in (older writing results hold a plain string). */
export function resultDate(r) {
    for (const v of [r?.createdAt, r?.submittedAt]) {
        if (v?.toDate) return v.toDate();
        if (typeof v === 'string') {
            const d = new Date(v.replace(' at ', ' '));
            if (!Number.isNaN(d.getTime())) return d;
        }
    }
    return null;
}

export const isPractice = (r) => r?.mode === 'analyse';

/** Both marked parts of a full mock and their average. Its writing is not
    marked, so this is never called the overall band. A part left unfinished
    has no band. */
export function fullmockBands(r) {
    const sittings = sittingsOf(r);
    const part = (skill) => {
        const s = sittings.find((x) => x.skill === skill);
        return s && coverageOf(s).complete ? convertToIELTS(s.score, s.total, skill) : null;
    };
    const listening = part('listening');
    const reading = part('reading');
    const both = listening !== null && reading !== null ? roundBand((listening + reading) / 2) : null;
    return { listening, reading, both };
}

/** submission id → overall band of its AI check */
export function aiBandMap(aiResults, overallOf) {
    const map = new Map();
    for (const a of aiResults) {
        const band = Number(overallOf(a.feedback));
        if (a.submissionId && band > 0) map.set(a.submissionId, band);
    }
    return map;
}

function skillSummary(marks) {
    const exam = marks.filter((m) => !m.practice);
    const practice = marks.filter((m) => m.practice);
    const recent = exam.slice(-LEVEL_WINDOW);
    const before = exam.slice(0, -LEVEL_WINDOW).slice(-LEVEL_WINDOW);
    const average = recent.length ? mean(recent.map((m) => m.band)) : null;
    const level = average === null ? null : roundBand(average);
    return {
        marks, level, average,
        // against the three results before those; null until there are some
        change: before.length ? level - roundBand(mean(before.map((m) => m.band))) : null,
        counted: recent.length,
        examCount: exam.length,
        practiceCount: practice.length,
        best: exam.length ? Math.max(...exam.map((m) => m.band)) : null,
    };
}

/** The overall level as it stands with these marks (they arrive in order). */
function overallOf(marks) {
    const levels = SKILLS
        .map((s) => marks[s].filter((m) => !m.practice).slice(-LEVEL_WINDOW))
        .filter((recent) => recent.length)
        .map((recent) => roundBand(mean(recent.map((m) => m.band))));
    return levels.length ? roundBand(mean(levels)) : null;
}

/**
 * results — every result of one student: { id, type, ... }
 * aiBands — from aiBandMap()
 */
export function computeProgress(results, aiBands = new Map()) {
    const marks = { listening: [], reading: [], writing: [] };
    const activity = {};
    const history = []; // the overall level after each exam result
    const add = (skill, band, r, date) => {
        marks[skill].push({ band, date, practice: isPractice(r), result: r });
        if (!isPractice(r)) history.push({ date, overall: overallOf(marks) });
    };

    const done = results.filter((r) => !isEmptyResult(r));
    const dated = done
        .map((r) => ({ r, date: resultDate(r) }))
        .sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0));

    for (const { r, date } of dated) {
        if (!date) continue;
        const day = date.toLocaleDateString('en-CA'); // YYYY-MM-DD, local time
        activity[day] = (activity[day] || 0) + 1;

        if (r.type === 'writing') {
            const band = aiBands.get(r.id);
            if (band) add('writing', band, r, date);
            continue;
        }
        for (const s of sittingsOf(r)) {
            if (coverageOf(s).complete) add(s.skill, convertToIELTS(s.score, s.total, s.skill), r, date);
        }
    }

    const skills = Object.fromEntries(SKILLS.map((s) => [s, skillSummary(marks[s])]));
    const known = SKILLS.filter((s) => skills[s].level !== null);
    const missing = SKILLS.filter((s) => skills[s].level === null);

    // the weakest and strongest of the skills that have a level, if they differ
    const ranked = [...known].sort((a, b) => skills[a].average - skills[b].average);
    const lowest = ranked[0];
    const highest = ranked[ranked.length - 1];
    const differ = known.length > 1 && skills[lowest].level !== skills[highest].level;

    return {
        skills, known, missing, activity, history,
        overall: known.length ? roundBand(mean(known.map((s) => skills[s].level))) : null,
        weakest: differ ? lowest : null,
        strongest: differ ? highest : null,
        totalTests: done.length,
    };
}
