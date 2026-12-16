import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { isEmptyResult } from './coverage';
import { questionReport } from './mistakes';

/* The question types of each test are worked out from the test document once
   and kept on this computer (a few bytes per question) for a week, so the
   tests themselves are not downloaded again on every visit. */
const STORE = 'yes-question-types:v2';
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const COLLECTIONS = { reading: 'readingTests', listening: 'listeningTests', fullmock: 'fullmockTests' };

let memory = null; // "reading:test-1" → { at, map }
function store() {
    if (!memory) {
        memory = new Map();
        try {
            const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
            for (const [key, entry] of Object.entries(saved)) {
                if (Date.now() - entry.at < KEEP_MS) memory.set(key, entry);
            }
        } catch { /* start empty */ }
    }
    return memory;
}
function persist() {
    try { localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(store()))); } catch { /* optional */ }
}

async function remember(type, docs) {
    const { typeMapOf } = await import('./typeMap');
    docs.forEach(([id, data]) => {
        let map = {};
        try { if (data) map = typeMapOf(type, data); } catch (err) { console.error(`Could not read the question types of ${type} ${id}:`, err); }
        store().set(`${type}:${id}`, { at: Date.now(), map });
    });
}

/** Map of "type:testId" → question types, for the tests behind these results. */
export async function loadTypeMaps(results) {
    const missing = { reading: new Set(), listening: new Set(), fullmock: new Set() };
    for (const r of results) {
        if (missing[r.type] && r.testId && !store().has(`${r.type}:${r.testId}`)) missing[r.type].add(String(r.testId));
    }
    let changed = false;
    await Promise.all(Object.entries(missing).map(async ([type, ids]) => {
        if (!ids.size) return;
        changed = true;
        if (ids.size > 25) {
            // most of the collection: one query instead of many small ones
            const snap = await getDocs(collection(db, COLLECTIONS[type]));
            const found = new Map(snap.docs.map((d) => [d.id, d.data()]));
            await remember(type, [...ids].map((id) => [id, found.get(id)]));
        } else {
            const docs = await Promise.all([...ids].map(async (id) => [id, (await getDoc(doc(db, COLLECTIONS[type], id))).data()]));
            await remember(type, docs);
        }
    }));
    if (changed) persist();
    return new Map([...store()].map(([key, entry]) => [key, entry.map]));
}

/** Where this student loses marks. `report` is null until it is ready. */
export function useQuestionReport(results, skill = 'all') {
    const [state, setState] = useState({ results: null, maps: null, error: false });
    const usable = useMemo(() => results.filter((r) => r.type !== 'writing' && !isEmptyResult(r)), [results]);

    useEffect(() => {
        if (!usable.length) return;
        let cancelled = false;
        loadTypeMaps(usable)
            .then((maps) => { if (!cancelled) setState({ results: usable, maps, error: false }); })
            .catch((err) => {
                console.error('Could not load the question types:', err);
                if (!cancelled) setState({ results: usable, maps: null, error: true });
            });
        return () => { cancelled = true; };
    }, [usable]);

    const ready = state.results === usable;
    const report = useMemo(
        () => (usable.length === 0 ? questionReport([], new Map()) : ready && state.maps ? questionReport(usable, state.maps, { skill }) : null),
        [usable, ready, state.maps, skill],
    );
    return { report, loading: usable.length > 0 && !ready, error: ready && state.error };
}
