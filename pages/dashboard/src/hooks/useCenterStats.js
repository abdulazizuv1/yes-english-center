import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, query, Timestamp, where } from 'firebase/firestore';
import { db } from '../firebase';
import { aiOverallBand, loadUsers } from './useResults';
import { loadTypeMaps } from './useQuestionReport';
import { aiBandMap, computeProgress, isPractice, resultDate } from './progress';
import { coverageOf, isEmptyResult, sittingsOf } from './coverage';
import { questionReport } from './mistakes';

/* The whole centre over a period, for the admin's Statistics page. One read
   of the period's results, kept for a few minutes. */
const SOURCES = [
    ['listening', 'resultsListening', 'createdAt'],
    ['reading', 'resultsReading', 'createdAt'],
    ['writing', 'resultsWriting', 'submittedAt'],
    ['fullmock', 'resultFullmock', 'createdAt'],
];
const KEEP_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const loads = new Map(); // days -> { at, promise }

/** Midnight `days - 1` days ago: the period is whole days and includes today. */
export function periodStart(days) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (days - 1));
    return d;
}

async function load(days) {
    const since = Timestamp.fromDate(periodStart(days));
    const [users, ai, ...perType] = await Promise.all([
        loadUsers(),
        getDocs(query(collection(db, 'aiWritingFeedback'), where('createdAt', '>=', since))),
        ...SOURCES.map(([, col, date]) => getDocs(query(collection(db, col), where(date, '>=', since)))),
    ]);
    const byEmail = new Map([...users].map(([uid, u]) => [u.email, uid]));
    const results = perType.flatMap((snap, i) => snap.docs.map((d) => {
        const r = { id: d.id, type: SOURCES[i][0], ...d.data() };
        return { ...r, uid: users.has(r.userId) ? r.userId : byEmail.get(r.name) || byEmail.get(r.email) || null };
    }))
        // the statistics are about students: staff try the tests too
        .filter((r) => r.uid && users.get(r.uid).role === 'student' && !isEmptyResult(r));
    const maps = await loadTypeMaps(results);
    return { users, results, maps, aiBands: aiBandMap(ai.docs.map((d) => d.data()), aiOverallBand) };
}

function loadOnce(days) {
    const known = loads.get(days);
    if (known && Date.now() - known.at < KEEP_MS) return known.promise;
    const promise = load(days);
    loads.set(days, { at: Date.now(), promise });
    promise.catch(() => loads.delete(days));
    return promise;
}

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

function summarise({ users, results, aiBands, maps }, days) {
    const byStudent = new Map();
    results.forEach((r) => {
        if (!byStudent.has(r.uid)) byStudent.set(r.uid, []);
        byStudent.get(r.uid).push(r);
    });

    const students = [...users].filter(([, u]) => u.role === 'student').map(([uid, u]) => {
        const own = byStudent.get(uid) || [];
        const progress = computeProgress(own, aiBands);
        const report = own.length ? questionReport(own, maps) : null;
        const last = own.reduce((m, r) => Math.max(m, resultDate(r)?.getTime() ?? 0), 0);
        return {
            uid, ...u,
            tests: own.length,
            last: last || null,
            overall: progress.overall,
            levels: Object.fromEntries(Object.entries(progress.skills).map(([s, v]) => [s, v.level])),
            weakest: report?.weakest[0] || null,
        };
    });

    // the average of whole mock tests: every part or passage was worked on
    const bands = { listening: [], reading: [], writing: [] };
    let whole = 0;
    let unfinished = 0;
    [...byStudent.values()].forEach((own) => {
        const { skills } = computeProgress(own, aiBands);
        Object.keys(bands).forEach((s) => skills[s].marks.forEach((m) => { if (!m.practice) bands[s].push(m.band); }));
    });
    results.forEach((r) => sittingsOf(r).forEach((s) => {
        if (isPractice(r)) return;
        if (coverageOf(s).complete) whole += 1; else unfinished += 1;
    }));

    const start = periodStart(days).getTime();
    const perDay = Array.from({ length: days }, (_, i) => {
        const date = new Date(start);
        date.setDate(date.getDate() + i);
        return { key: date.toLocaleDateString('en-CA'), date, mock: 0, practice: 0, students: new Set() };
    });
    const index = new Map(perDay.map((d) => [d.key, d]));
    results.forEach((r) => {
        const day = index.get(resultDate(r)?.toLocaleDateString('en-CA'));
        if (!day) return;
        day[isPractice(r) ? 'practice' : 'mock'] += 1;
        day.students.add(r.uid);
    });

    const today = perDay[perDay.length - 1];
    return {
        students,
        total: results.length,
        active: byStudent.size,
        practice: results.filter(isPractice).length,
        today: { tests: today.mock + today.practice, students: today.students.size },
        averages: Object.fromEntries(Object.entries(bands).map(([s, list]) => [s, { band: mean(list), tests: list.length }])),
        whole, unfinished,
        perDay: perDay.map((d) => ({ ...d, students: d.students.size })),
    };
}

export function useCenterStats(days, enabled) {
    const [state, setState] = useState({ days: null, data: null, error: false });
    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;
        loadOnce(days)
            .then((data) => { if (!cancelled) setState({ days, data, error: false }); })
            .catch((err) => {
                console.error('Could not load the statistics:', err);
                if (!cancelled) setState({ days, data: null, error: true });
            });
        return () => { cancelled = true; };
    }, [days, enabled]);

    const current = state.days === days;
    const data = current ? state.data : null;
    const stats = useMemo(() => (data ? summarise(data, days) : null), [data, days]);
    const reports = useMemo(() => (data ? {
        reading: questionReport(data.results, data.maps, { skill: 'reading' }),
        listening: questionReport(data.results, data.maps, { skill: 'listening' }),
    } : null), [data]);
    return { stats, reports, loading: !current, error: current && state.error };
}

/** One student's account for the admin's student page. */
export function useStudent(uid) {
    const [state, setState] = useState({ uid: null, student: null, error: false });
    useEffect(() => {
        let cancelled = false;
        loadUsers()
            .then((users) => { if (!cancelled) setState({ uid, student: users.get(uid) || null, error: false }); })
            .catch(() => { if (!cancelled) setState({ uid, student: null, error: true }); });
        return () => { cancelled = true; };
    }, [uid]);
    return { student: state.uid === uid ? state.student : null, loading: state.uid !== uid, error: state.error };
}

export const daysAgo = (ms) => Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / DAY_MS + 0.5);
