import { useEffect, useMemo, useState } from 'react';
import { auth } from '../firebase';
import { callTests } from '../../../mock/engine/api.js';
import { isEmptyResult } from './coverage';
import { questionReport } from './mistakes';

/* The server works out the question types of each test (functions/
   questionTypes.js). They are a few bytes per question and are kept on this
   computer for a week, so they are not asked for again on every visit. */
const STORE = 'yes-question-types:v3';
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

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

/** Map of "type:testId" → question types, for the tests behind these results. */
export async function loadTypeMaps(results) {
    const missing = { reading: new Set(), listening: new Set(), fullmock: new Set() };
    for (const r of results) {
        if (missing[r.type] && r.testId && !store().has(`${r.type}:${r.testId}`)) missing[r.type].add(String(r.testId));
    }
    if (Object.values(missing).some((ids) => ids.size)) {
        const tests = Object.fromEntries(Object.entries(missing).map(([type, ids]) => [type, [...ids]]));
        const { types } = await callTests(auth, { action: 'types', tests });
        Object.entries(types).forEach(([key, map]) => store().set(key, { at: Date.now(), map }));
        persist();
    }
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
