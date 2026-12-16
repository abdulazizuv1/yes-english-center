import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, Timestamp, where } from 'firebase/firestore';
import { db } from '../firebase';

/* The dashboard's half of "who is online": the test pages write the same
   record (pages/mock/engine/presence.js). Failures are ignored on purpose. */
const BEAT_MS = 60 * 1000;
const IDLE_MS = 5 * 60 * 1000;
/** A record not renewed for this long counts as offline. */
const ONLINE_MS = 2.5 * 60 * 1000;

export function usePresenceBeat(uid) {
    useEffect(() => {
        if (!uid) return;
        let touched = Date.now();
        const touch = () => { touched = Date.now(); };
        const events = ['pointerdown', 'keydown', 'wheel', 'touchmove'];
        events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
        const beat = () => {
            if (document.visibilityState !== 'visible' || Date.now() - touched > IDLE_MS) return;
            setDoc(doc(db, 'presence', uid), { place: 'dashboard', at: serverTimestamp() }).catch(() => {});
        };
        const first = setTimeout(beat, 2000);
        const timer = setInterval(beat, BEAT_MS);
        return () => {
            clearTimeout(first);
            clearInterval(timer);
            events.forEach((e) => window.removeEventListener(e, touch));
        };
    }, [uid]);
}

/** Staff only: everybody online now, live. `people` is null until known. */
export function useOnline() {
    const [records, setRecords] = useState(null);
    const [error, setError] = useState(false);
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const since = Timestamp.fromMillis(Date.now() - ONLINE_MS);
        const unsub = onSnapshot(
            query(collection(db, 'presence'), where('at', '>', since)),
            (snap) => {
                setRecords(snap.docs.map((d) => ({ uid: d.id, ...d.data(), seen: d.data().at?.toMillis?.() ?? Date.now() })));
                setNow(Date.now());
                setError(false);
            },
            (err) => { console.error('Could not read who is online:', err); setError(true); },
        );
        // the query cannot tell that a record has gone stale; the clock does
        const timer = setInterval(() => setNow(Date.now()), 20000);
        return () => { unsub(); clearInterval(timer); };
    }, []);

    const people = records?.filter((r) => now - r.seen < ONLINE_MS) ?? null;
    return { people, now, error };
}
