// "Who is practising right now", for the admin's Statistics page.
//
// While a test page is open and in use it writes one small document about the
// student every minute: presence/{uid}. Nobody writes "I left": a record that
// has not been renewed for a few minutes simply counts as offline.
//
// It only ever helps the statistics, so every failure is ignored: no
// internet, or Firestore rules that do not know the collection yet, must
// never reach the student.
const BEAT_MS = 60 * 1000;
const CHECK_MS = 4 * 1000;        // so the first record follows "Start test" at once
const IDLE_MS = 10 * 60 * 1000;   // nobody touched the page for this long: not practising

/**
 * describe() says what the student is doing, or returns null before the
 * test has begun and after it is handed in:
 * { type, testId, mode, part, startedAt }
 */
export function startPresence({ db, doc, setDoc, serverTimestamp }, uid, describe) {
  if (!db || !doc || !setDoc || !serverTimestamp || !uid) return;
  let touched = Date.now();
  let sent = 0;
  const touch = () => { touched = Date.now(); };
  ["pointerdown", "keydown", "scroll"].forEach((e) =>
    window.addEventListener(e, touch, { passive: true, capture: true }));

  const beat = async () => {
    if (Date.now() - sent < BEAT_MS) return;
    if (document.visibilityState !== "visible" || navigator.onLine === false) return;
    if (Date.now() - touched > IDLE_MS) return;
    try {
      const now = describe();
      if (!now) return;
      sent = Date.now();   // also when it fails: the next try is a minute away
      await setDoc(doc(db, "presence", uid), {
        place: "test",
        type: now.type,
        testId: String(now.testId || "").slice(0, 200),
        mode: now.mode,
        part: (now.part || 0) + 1,
        startedAt: now.startedAt || null,
        at: serverTimestamp(),
      });
    } catch { /* statistics only */ }
  };

  setInterval(beat, CHECK_MS);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") touch(); });
}
