/* Which question type every question of a test is. Results only keep answers,
   so the type is read from the test itself with the test pages' own engine
   (the same numbering, so q7 here is q7 in the result).

   Kept out of the main bundle: load it with import(). */
import { gradeItem } from '../../../mock/engine/grade.js';
import { numberQuestions, buildItems } from '../../../mock/reading/components/questions.js';
import { buildParts } from '../../../mock/listening/components/questions.js';
import { listeningData, readingData } from '../../../mock/full/flow.js';

const plain = (v) => String(typeof v === 'string' ? v : v ? JSON.stringify(v) : '')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase();

/* Tests were entered over years with whatever form fitted, so a heading task
   may be saved as "match-person". The instruction the student reads is the
   reliable source; the saved kind decides only when it says nothing. */
function typeOf(item, skill, instruction) {
    const text = `${instruction} ${plain(item.title)} ${plain(item.question)} ${plain(item.heading)} ${plain(item.stem)}`;
    switch (item.kind) {
        case 'gap':
        case 'gap-group': return /answer the questions? below/.test(text) ? 'short' : 'gap';
        case 'table': return 'table';
        case 'choice': return item.style === 'mc' ? 'mc' : item.style;
        case 'multi-select': return 'multi';
        case 'map-labelling': return 'map';
        case 'match':
        case 'match-group':
        case 'drag-slots':
        case 'drag-inline':
            if (skill === 'listening') return 'matching';
            if (/heading/.test(text)) return 'headings';
            if (/correct ending|sentence endings?/.test(text)) return 'endings';
            if (item.kind === 'drag-inline' || /complete the (summary|notes|text|table)|list of (words|phrases)/.test(text)) return 'wordbank';
            if (/which (paragraph|section|part)|contains? the following|following information/.test(text)) return 'information';
            if (/match|classify|list of|people|following statements/.test(text)) return 'features';
            return item.matchStyle === 'paragraph-matching' ? 'information' : 'features';
        default: return null;
    }
}

function mapOf(itemsByPart, skill) {
    const map = {};
    itemsByPart.forEach((items, part) => {
        let kind = '';
        let instruction = '';
        for (const item of items) {
            // the instruction is written once, above the first question of a set
            if (item.instruction) instruction = plain(item.instruction);
            else if (item.kind !== kind) instruction = '';
            if (item.kind !== 'content') kind = item.kind;
            const type = typeOf(item, skill, instruction);
            if (!type) continue;
            const rows = gradeItem(item, {});
            // "choose two": its letters are right in any order, so its questions stay together
            rows.forEach((row) => { map[row.id] = item.kind === 'multi-select' ? [type, part + 1, rows[0].id] : [type, part + 1]; });
        }
    });
    return map;
}

const sectionsOf = (d) => d?.sections || d?.parts?.sections || (Array.isArray(d?.parts) ? d.parts : []);

/** Question id → [type, part, group?] for both halves a test may have. */
export function typeMapOf(type, test) {
    const data = JSON.parse(JSON.stringify(test)); // the engine writes its numbers into the document
    const listening = (d) => mapOf(buildParts(sectionsOf(d)).items, 'listening');
    const reading = (d) => {
        const passages = d.passages || [];
        numberQuestions(passages);
        return mapOf(buildItems(passages), 'reading');
    };
    if (type === 'listening') return { listening: listening(data) };
    if (type === 'reading') return { reading: reading(data) };
    return { listening: listening(listeningData(data)), reading: reading(readingData(data)) };
}
