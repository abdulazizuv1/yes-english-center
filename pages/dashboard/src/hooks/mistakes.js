/* Where marks are lost: accuracy by question type, the reasons behind wrong
   answers, and time. Pure functions; mock and analyse sittings both count,
   because a mistake teaches the same either way.

   A passage or part the student never touched is left out: those blanks say
   nothing about the type. A blank inside a part they worked on is a lost mark. */
import { textAnswerCorrect, splitAnswerVariants } from '../../../mock/engine/grade.js';
import { coverageOf, isBlank, partOf, questionNumber, sittingsOf } from './coverage.js';
import { isPractice, resultDate } from './progress.js';

/** Fewer questions than this is luck, not a pattern. */
export const MIN_QUESTIONS = 8;
const RECENT_MISTAKES = 12;

export const TYPE_NAMES = {
    gap: 'Gap filling',
    short: 'Short answers',
    table: 'Table completion',
    tfng: 'True / False / Not Given',
    ynng: 'Yes / No / Not Given',
    mc: 'Multiple choice',
    multi: 'Choose two or more',
    headings: 'Matching headings',
    endings: 'Sentence endings',
    wordbank: 'Summary with a word list',
    information: 'Finding information in paragraphs',
    features: 'Matching names and statements',
    matching: 'Matching',
    map: 'Map and diagram labelling',
};

const GAP_TYPES = new Set(['gap', 'short', 'table']);
const NOT_GIVEN_TYPES = new Set(['tfng', 'ynng']);

export const REASONS = {
    blank: { name: 'Left empty', tip: 'A wrong answer costs nothing in IELTS. Always write a guess before time runs out.' },
    spelling: { name: 'Spelling', tip: 'The word was right but misspelt, and that gets no mark. Copy it letter by letter and check it again at the end.' },
    plural: { name: 'Singular or plural', tip: 'Look at the words around the gap: “a”, “many” or the verb tells you if an “s” is needed.' },
    words: { name: 'Extra or missing words', tip: 'Read the word limit again and write only what the gap needs, without repeating words already printed.' },
    notGiven: { name: 'Not Given mixed up', tip: 'False or No means the text says the opposite. Not Given means the text does not say. Do not use what you already know.' },
    opposite: { name: 'True and False swapped', tip: 'Watch for words that turn a statement round: only, all, never, before, more than.' },
    other: { name: 'Different answer', tip: 'Go back to the result and find the sentence that proves the right answer. Compare its words with the question.' },
};

/** An answer as a student reads it: "b" → "B", a key with variants → "holiday / holidays" */
export function answerText(v) {
    const list = (Array.isArray(v) ? v : [v]).flatMap((x) => splitAnswerVariants(x ?? ''));
    return [...new Set(list)].map((x) => (x.length === 1 ? x.toUpperCase() : x)).join(' / ');
}

const clean = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Edits between two words, at most `max` + 1 */
function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) {
            next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        row = next;
    }
    return row[b.length];
}

const singular = (w) => w.replace(/(ches|shes|sses|xes)$/, (m) => m.slice(0, -2)).replace(/ies$/, 'y').replace(/s$/, '');

/** Why a wrong answer is wrong, as far as the answer itself can tell. */
export function reasonOf(type, user, expected) {
    if (isBlank(user)) return 'blank';
    const u = clean(Array.isArray(user) ? user[0] : user);
    const keys = (expected || []).flatMap((k) => splitAnswerVariants(k)).flatMap((k) => k.split('/')).map(clean).filter(Boolean);
    if (NOT_GIVEN_TYPES.has(type)) {
        const ng = (v) => v.replace(/[^a-z]/g, '') === 'notgiven';
        return ng(u) || keys.some(ng) ? 'notGiven' : 'opposite';
    }
    if (!GAP_TYPES.has(type) && !(type === 'map' && keys.some((k) => k.length > 2))) return 'other';
    for (const k of keys) {
        if (u !== k && singular(u) === singular(k)) return 'plural';
    }
    for (const k of keys) {
        if (/\d/.test(k) && k.replace(/\D/g, '') !== u.replace(/\D/g, '')) continue; // 15 for 50 is no misspelling
        const max = k.length >= 8 ? 2 : k.length >= 4 ? 1 : 0;
        if (max && distance(u, k, max) <= max) return 'spelling';
    }
    const words = (v) => v.split(/[\s-]+/);
    for (const k of keys) {
        const [uw, kw] = [words(u), words(k)];
        if (kw.every((w) => uw.includes(w)) || uw.every((w) => kw.includes(w) && w.length > 2)) return 'words';
    }
    return 'other';
}

/* "Choose two" answers are stored question by question, but a student only
   ticks letters: B and D are both right whichever was stored first. So right
   letters are paired first, then the wrong ones with the keys that are left. */
function pairGroup(rows) {
    const users = rows.map((r) => r.user).filter((u) => !isBlank(u));
    const keys = rows.map((r) => r.expected);
    const pairs = [];
    for (let i = users.length - 1; i >= 0; i--) {
        const k = keys.findIndex((key) => textAnswerCorrect(users[i], key));
        if (k >= 0) pairs.push({ user: users.splice(i, 1)[0], expected: keys.splice(k, 1)[0], correct: true });
    }
    keys.forEach((expected) => pairs.push({ user: users.shift(), expected, correct: false }));
    rows.forEach((r, i) => Object.assign(r, pairs[i], { blank: isBlank(pairs[i].user) }));
}

/** Every marked question of one sitting that counts. */
function rowsOf(sitting, map) {
    const { skill, answers, correctAnswers } = sitting;
    const rows = Object.entries(correctAnswers || {}).map(([id, expectedRaw]) => {
        const [type, part, group] = map?.[id] || map?.[id.replace(/^reading_/, '')] || [null, partOf(skill, questionNumber(id))];
        const expected = Array.isArray(expectedRaw) ? expectedRaw : [expectedRaw];
        const user = answers?.[id];
        return { number: questionNumber(id), type, part, group, user, expected, blank: isBlank(user), correct: textAnswerCorrect(user, expected) };
    });
    const groups = new Map();
    rows.forEach((r) => { if (r.group) groups.set(r.group, [...(groups.get(r.group) || []), r]); });
    groups.forEach(pairGroup);
    const touched = new Set(rows.filter((r) => !r.blank).map((r) => r.part));
    return rows.filter((r) => touched.has(r.part) && !r.expected.every(isBlank));
}

/** Minutes for a whole test, seconds for each question of the parts that were worked on. */
const paceOf = (t) => (t.questions ? {
    minutes: t.whole ? Math.round(t.wholeSeconds / t.whole / 60) : null,
    tests: t.whole,
    perQuestion: Math.round(t.seconds / t.questions),
} : null);

const rate = (c, t) => (t ? Math.round((c / t) * 100) : null);

/**
 * results: any results (one student's or everybody's), in any order.
 * maps: "reading:test-1" → typeMapOf(...)
 */
export function questionReport(results, maps, { skill = 'all' } = {}) {
    const types = new Map();
    const parts = new Map();
    const reasons = Object.fromEntries(Object.keys(REASONS).map((k) => [k, 0]));
    const clock = () => ({ seconds: 0, questions: 0, whole: 0, wholeSeconds: 0 });
    const time = { listening: { mock: clock(), practice: clock() }, reading: { mock: clock(), practice: clock() } };
    let sittings = 0;
    let wrong = 0;

    const dated = results
        .map((r) => ({ r, at: resultDate(r)?.getTime() ?? 0 }))
        .sort((a, b) => b.at - a.at); // newest first: mistakes are shown in this order

    for (const { r } of dated) {
        for (const s of sittingsOf(r)) {
            const rows = rowsOf(s, maps.get(`${r.type}:${r.testId}`)?.[s.skill]);
            if (!rows.length) continue;
            if (s.seconds > 0) {
                const t = time[s.skill][isPractice(r) ? 'practice' : 'mock'];
                t.seconds += s.seconds;
                t.questions += rows.length;
                if (coverageOf(s).complete) { t.whole += 1; t.wholeSeconds += s.seconds; }
            }
            if (skill !== 'all' && s.skill !== skill) continue;
            sittings += 1;

            const seen = new Set();
            for (const row of rows) {
                const partKey = `${s.skill}:${row.part}`;
                if (!parts.has(partKey)) parts.set(partKey, { skill: s.skill, part: row.part, total: 0, correct: 0 });
                const p = parts.get(partKey);
                p.total += 1;
                if (row.correct) p.correct += 1;

                const reason = row.correct ? null : reasonOf(row.type, row.user, row.expected);
                if (reason) { reasons[reason] += 1; wrong += 1; }
                if (!row.type) continue; // the test was deleted: its types are unknown

                const key = `${s.skill}:${row.type}`;
                if (!types.has(key)) {
                    types.set(key, {
                        key, skill: s.skill, type: row.type, name: TYPE_NAMES[row.type],
                        total: 0, correct: 0, blank: 0, sittings: 0, perSitting: [], reasons: {}, mistakes: [],
                    });
                }
                const t = types.get(key);
                if (!seen.has(key)) { seen.add(key); t.sittings += 1; t.perSitting.push({ total: 0, correct: 0 }); }
                const now = t.perSitting[t.perSitting.length - 1];
                t.total += 1; now.total += 1;
                if (row.correct) { t.correct += 1; now.correct += 1; } else {
                    if (row.blank) t.blank += 1;
                    t.reasons[reason] = (t.reasons[reason] || 0) + 1;
                    if (!row.blank && t.mistakes.length < RECENT_MISTAKES) {
                        t.mistakes.push({ result: r, skill: s.skill, number: row.number, user: row.user, expected: row.expected, reason, practice: isPractice(r) });
                    }
                }
            }
        }
    }

    const list = [...types.values()].map((t) => {
        // the newer half of the sittings against the older half
        const half = Math.floor(t.perSitting.length / 2);
        const sum = (a) => a.reduce((x, y) => ({ total: x.total + y.total, correct: x.correct + y.correct }), { total: 0, correct: 0 });
        const newer = sum(t.perSitting.slice(0, half));
        const older = sum(t.perSitting.slice(half));
        return {
            ...t,
            accuracy: rate(t.correct, t.total),
            trend: newer.total >= MIN_QUESTIONS && older.total >= MIN_QUESTIONS
                ? rate(newer.correct, newer.total) - rate(older.correct, older.total) : null,
            lostPerTest: (t.total - t.correct) / t.sittings,
            enough: t.total >= MIN_QUESTIONS,
        };
    }).sort((a, b) => a.accuracy - b.accuracy);

    const ranked = list.filter((t) => t.enough);
    const take = Math.min(3, Math.floor(ranked.length / 2)); // never the same type on both sides
    return {
        sittings, wrong, reasons,
        types: list,
        weakest: ranked.slice(0, take || (ranked.length === 1 && ranked[0].accuracy < 60 ? 1 : 0)),
        strongest: take ? ranked.slice(-take).reverse() : [],
        parts: [...parts.values()].map((p) => ({ ...p, accuracy: rate(p.correct, p.total) }))
            .sort((a, b) => a.skill.localeCompare(b.skill) || a.part - b.part),
        pace: Object.fromEntries(Object.entries(time).map(([s, t]) => [s, { mock: paceOf(t.mock), practice: paceOf(t.practice) }])),
    };
}

/* How to work on each type: what to do, in the order to do it. */
export const TYPE_TIPS = {
    gap: ['Before you read or listen, decide what is missing: a noun, a number, a place?', 'Take the word exactly as it is in the text. Do not change its form.', 'Check the word limit and the spelling last.'],
    short: ['Underline the question word: who, when, how many.', 'Answer with words from the text only, within the word limit.', 'No full sentences are needed.'],
    table: ['Read the headings of the row and the column first: they say what kind of word you need.', 'The answers usually follow the order of the text or recording.', 'Check units and plurals.'],
    tfng: ['Find the sentence in the text before you decide.', 'Text says the same: True. Text says the opposite: False. Text does not say: Not Given.', 'If you are arguing with yourself for a minute, it is usually Not Given.'],
    ynng: ['These ask what the writer thinks, not what is a fact.', 'Look for opinion words: believes, should, unfortunately.', 'No opinion on that exact point means Not Given.'],
    mc: ['Read the question, not the options, and find the place in the text first.', 'Cross out options that use the same words but say something different.', 'Choose the one that the text proves, not the one that sounds true.'],
    multi: ['Check how many answers are asked for.', 'Treat every option as a True or False question.', 'The answers can come in any order, and from different places.'],
    headings: ['Read the first two and the last sentence of the paragraph.', 'Say its main idea in your own words, then look at the list.', 'A heading that matches one detail is a trap: it must fit the whole paragraph.'],
    endings: ['The beginnings follow the order of the text: find each one there.', 'Cross out endings that do not fit the grammar.', 'Check that the whole sentence means what the text says.'],
    wordbank: ['Decide if the gap needs a noun, verb or adjective, and cross out the rest of the list.', 'The words in the list are usually synonyms of the words in the text.', 'Read the finished summary once as a whole.'],
    information: ['Underline what is asked for: an example, a reason, a comparison.', 'Do these last: after the other questions you already know where things are.', 'A paragraph can be used twice, and the order is mixed.'],
    features: ['Mark every place where each name appears in the text.', 'Read the sentences around each name, then look at the statements.', 'The text says the idea in other words, so compare meaning, not words.'],
    matching: ['Read all the options before the recording starts.', 'The speaker uses other words for the same idea: think of synonyms.', 'Cross out an option only when the speaker has rejected it clearly.'],
    map: ['Find “you are here” or the entrance, and the compass if there is one.', 'Follow the speaker with your finger: opposite, next to, at the far end.', 'The numbers on the map follow the order of the recording.'],
};
