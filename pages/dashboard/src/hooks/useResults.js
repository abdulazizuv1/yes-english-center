import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { collection, query, where, getDocs, getCountFromServer, orderBy, limit, startAfter, or, doc, getDoc, setDoc } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { aiBandMap, computeProgress, convertToIELTS, fullmockBands, resultDate } from './progress';
import { PART_NAME, coverageOf, isEmptyResult, sittingsOf } from './coverage';

export { convertToIELTS };

export function getBandClass(band) {
  const s = parseFloat(band);
  if (s >= 9.0) return 'band-9';
  if (s >= 8.0) return 'band-8';
  if (s >= 7.0) return 'band-7';
  if (s >= 6.0) return 'band-6';
  if (s >= 5.0) return 'band-5';
  return 'band-low';
}

export function getTypeIcon(type) {
  return { listening: '🎧', reading: '📖', writing: '✍️', fullmock: '🎓' }[type] || '📝';
}

export function formatType(type) {
  return { listening: 'Listening', reading: 'Reading', writing: 'Writing', fullmock: 'Full Mock' }[type] || type;
}

const COLLECTIONS = {
  listening: 'resultsListening',
  reading: 'resultsReading',
  writing: 'resultsWriting',
  fullmock: 'resultFullmock',
};

const TEST_COLLECTIONS = {
  listening: 'listeningTests',
  reading: 'readingTests',
  writing: 'writingTests',
  fullmock: 'fullmockTests',
};

/* ─── Shared timestamp helpers ─── */
function tsOf(r) {
  return resultDate(r) || new Date(0);
}

function byNewest(a, b) {
  return tsOf(b) - tsOf(a);
}

/* ─── Test title resolution with module-level cache ───
   Titles come from a handful of test docs, so fetch each test doc at most
   once per session instead of once per result row. */
const titleCache = new Map(); // "type:testId" -> title string

export function fallbackTitle(type, testId) {
  const num = numberFromId(testId) ?? '';
  return `${formatType(type)} Test ${num}`.toString().trim();
}

/* ─── Test numbering ───
   A test's real number is the one in its document id (test-12): it drives
   the URL, the student's "Test N" label and the order tests are meant to be
   taken in. Titles are admin-typed and unreliable for ordering — listening
   test-12 is titled "Practice T3" and test-28 "Listening test 29", so
   sorting by title put test-12 between 2 and 3. */
export function numberFromId(value) {
  // last run of digits: "ielts-listening-5" → 5, "test-12" → 12
  const m = String(value ?? '').match(/(\d+)(?!.*\d)/);
  return m ? parseInt(m[1], 10) : null;
}

export function testNumber(test) {
  return (
    numberFromId(test?.id) ??
    numberFromId(test?.testId) ??
    numberFromId(test?.title) ??
    Number.MAX_SAFE_INTEGER // unnumbered tests sort last, never first
  );
}

export function byTestNumber(a, b) {
  const diff = testNumber(a) - testNumber(b);
  return diff !== 0 ? diff : String(a?.id ?? '').localeCompare(String(b?.id ?? ''));
}

/* The name shown for a test. Whatever number the student reads has to be
   the test they land on, and links go by document id — so a title
   carrying a *different* number ("Listening test 24" stored in test-23)
   is replaced by the canonical name. A title with no number of its own
   ("MOCK OFFICIAL") is a real name and is kept. */
export function displayTestName(test, type) {
  const num = testNumber(test);
  const canonical = `${formatType(type)} Test ${num === Number.MAX_SAFE_INTEGER ? '' : num}`.trim();
  const raw = String(test?.title || test?.name || '').trim();
  if (!raw) return canonical;
  const titleNum = numberFromId(raw);
  if (titleNum === null || titleNum === num) return raw;
  return canonical;
}

async function resolveDisplayTitles(results) {
  // reading/fullmock always use the numeric fallback — no fetch needed
  results.forEach(r => {
    if (r.type === 'reading' || r.type === 'fullmock') {
      r.displayTitle = fallbackTitle(r.type, r.testId);
    } else if (!r.testId) {
      r.displayTitle = `${formatType(r.type)} Test`;
    }
  });

  // listening/writing use the test doc title — batch-fetch unique uncached ids
  const pending = new Map(); // cacheKey -> {type, testId}
  results.forEach(r => {
    if ((r.type === 'listening' || r.type === 'writing') && r.testId) {
      const key = `${r.type}:${r.testId}`;
      if (!titleCache.has(key)) pending.set(key, { type: r.type, testId: r.testId });
    }
  });

  await Promise.all([...pending.values()].map(async ({ type, testId }) => {
    const key = `${type}:${testId}`;
    try {
      const snap = await getDoc(doc(db, TEST_COLLECTIONS[type], testId));
      const data = snap.exists() ? snap.data() : null;
      titleCache.set(key, displayTestName({ id: testId, ...(data || {}) }, type));
    } catch (err) {
      console.error(`Failed to fetch ${type} test title for ${testId}:`, err);
      titleCache.set(key, fallbackTitle(type, testId));
    }
  }));

  results.forEach(r => {
    if ((r.type === 'listening' || r.type === 'writing') && r.testId) {
      r.displayTitle = titleCache.get(`${r.type}:${r.testId}`);
    }
  });
}

/* ─── A student's own results ───
   Read once per visit and shared by Home, My Progress and the test lists.
   Tests open as separate pages, so coming back from one always starts fresh.
   A failed read is not kept and reaches the page as an error: "no results
   yet" must never stand in for "could not load". */
const ownResults = new Map(); // "uid:type" -> Promise<results>

function cached(key, load) {
  if (!ownResults.has(key)) {
    const p = load();
    ownResults.set(key, p);
    p.catch(() => ownResults.delete(key));
  }
  return ownResults.get(key);
}

/* `email` finds results saved before they carried a uid; staff looking at a
   student pass the student's, otherwise it is the signed-in person's own. */
function fetchResults(userId, type, email) {
  return cached(`${userId}:${type}`, async () => {
    const userEmail = email || auth?.currentUser?.email || "MISSING_EMAIL";
    const snap = await getDocs(query(collection(db, COLLECTIONS[type]), or(
      where('userId', '==', userId),
      where('name', '==', userEmail),
      where('email', '==', userEmail)
    )));
    const results = snap.docs.map(d => ({ id: d.id, type, ...d.data() }));
    await resolveDisplayTitles(results);
    return results.sort(byNewest);
  });
}

function fetchAIResults(userId) {
  return cached(`${userId}:aifeedback`, async () => {
    const snap = await getDocs(query(collection(db, 'aiWritingFeedback'), where('userId', '==', userId)));
    return snap.docs.map(d => ({ id: d.id, type: 'aifeedback', ...d.data() })).sort(byNewest);
  });
}

const ALL_TYPES = Object.keys(COLLECTIONS);
const NONE = [];

/* Results of the given types, newest first, with the band of every
   AI-checked writing test (submission id → band). */
function useResultsOf(userId, types, email = '') {
  const key = userId && types.length ? JSON.stringify([userId, types, email]) : '';
  const [state, setState] = useState({ key: '', results: [], aiResults: [], error: false });

  useEffect(() => {
    if (!key) return;
    const [uid, wanted, mail] = JSON.parse(key);
    let cancelled = false;
    Promise.all([
      Promise.all(wanted.map(type => fetchResults(uid, type, mail))),
      wanted.includes('writing') ? fetchAIResults(uid) : [],
    ])
      .then(([perType, aiResults]) => {
        if (!cancelled) setState({ key, results: perType.flat().sort(byNewest), aiResults, error: false });
      })
      .catch(err => {
        console.error('Failed to fetch results:', err);
        if (!cancelled) setState({ key, results: [], aiResults: [], error: true });
      });
    return () => { cancelled = true; };
  }, [key]);

  const current = state.key === key && key !== '';
  const results = current ? state.results : NONE;
  const aiResults = current ? state.aiResults : NONE;
  const aiBands = useMemo(() => aiBandMap(aiResults, aiOverallBand), [aiResults]);
  return { results, aiResults, aiBands, loading: !current, error: current && state.error };
}
/* ─── Hook: everything the student has done, and the level it adds up to ─── */
export function useProgress(userId, email) {
  const data = useResultsOf(userId, ALL_TYPES, email);
  const progress = useMemo(() => computeProgress(data.results, data.aiBands), [data.results, data.aiBands]);
  return { ...data, progress };
}

/* ─── Hook: the student's results for one kind of test, grouped by test ─── */
export function useResultsByTest(userId, type) {
  const { results, aiBands, loading, error } = useResultsOf(userId, COLLECTIONS[type] ? [type] : NONE);
  const byTest = useMemo(() => {
    const map = new Map(); // test id -> results, newest first
    results.forEach(r => {
      if (isEmptyResult(r)) return; // opened and handed in empty: not done
      if (!map.has(r.testId)) map.set(r.testId, []);
      map.get(r.testId).push(r);
    });
    return map;
  }, [results]);
  return { byTest, aiBands, loading, error };
}

/* ─── Hook: tests for a skill ─── */
export function useTests(type) {
  const [tests, setTests] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!type) return;
    const col = TEST_COLLECTIONS[type];
    if (!col) return;
    let cancelled = false;
    (async () => {
      setTests([]);
      setLoading(true);
      try {
        const snap = await getDocs(collection(db, col));
        const arr = [];
        snap.forEach(d => arr.push({ id: d.id, ...d.data() }));
        arr.sort(byTestNumber);
        if (!cancelled) { setTests(arr); setLoading(false); }
      } catch (err) {
        console.error(`Failed to fetch ${type} tests:`, err);
        if (!cancelled) { setTests([]); setLoading(false); }
      }
    })();
    return () => { cancelled = true; };
  }, [type]);

  return { tests, loading };
}

/* ─── Admin: every student's results, a page at a time ───
   The collections hold thousands of results (reading alone ~5 300), so the
   admin list reads the newest ADMIN_PAGE_SIZE and fetches the next page only
   when asked. Writing results are dated by `submittedAt`, the others by
   `createdAt`. Search goes by student: the users list is small (a few hundred
   docs), so it is matched in memory and only those students' results are read. */
export const ADMIN_PAGE_SIZE = 25;
/* Firestore's `in` filter takes at most 30 values */
export const ADMIN_SEARCH_MAX_STUDENTS = 30;

const ADMIN_SOURCES = {
  listening: { col: 'resultsListening', date: 'createdAt' },
  reading: { col: 'resultsReading', date: 'createdAt' },
  writing: { col: 'resultsWriting', date: 'submittedAt' },
  fullmock: { col: 'resultFullmock', date: 'createdAt' },
  aifeedback: { col: 'aiWritingFeedback', date: 'createdAt' },
};

let usersPromise = null; // uid -> { name, email, username }, read once per session
export function loadUsers() {
  if (!usersPromise) {
    usersPromise = getDocs(collection(db, 'users'))
      .then(snap => {
        const map = new Map();
        snap.forEach(d => {
          const u = d.data();
          map.set(d.id, { name: u.name || u.email || d.id, email: u.email || '', username: u.username || '', role: u.role || 'student', photoURL: u.photoURL || '' });
        });
        return map;
      })
      .catch(err => { usersPromise = null; throw err; });
  }
  return usersPromise;
}

/* Results carry the student's email as `name` and AI checks only the uid, so
   the real name comes from the users list. Without it the rows still show. */
async function decorateAdminRows(type, rows) {
  const [users] = await Promise.all([
    loadUsers().catch(err => {
      console.error('Failed to fetch users:', err);
      return new Map();
    }),
    type === 'aifeedback' ? null : resolveDisplayTitles(rows),
  ]);
  rows.forEach(r => {
    const u = users.get(r.userId);
    r.email = u?.email || r.email || '';
    r.name = u?.name || r.name || r.userId;
  });
  return rows;
}

async function fetchAdminPage(type, after) {
  const src = ADMIN_SOURCES[type];
  const parts = [orderBy(src.date, 'desc')];
  if (after) parts.push(startAfter(after));
  parts.push(limit(ADMIN_PAGE_SIZE + 1)); // one extra says whether there is a next page
  const snap = await getDocs(query(collection(db, src.col), ...parts));
  const docs = snap.docs.slice(0, ADMIN_PAGE_SIZE);
  const rows = docs.map(d => ({ id: d.id, type, ...d.data() }));
  await decorateAdminRows(type, rows);
  return { rows, last: docs[docs.length - 1] || null, hasMore: snap.docs.length > ADMIN_PAGE_SIZE };
}

/* Newest results first, ADMIN_PAGE_SIZE at a time; loadMore() appends the next page. */
export function useAdminResults(type) {
  // every update is tagged with its type, so a previous type's answers never show
  const [state, setState] = useState({ type: null, rows: [], total: null, loadingMore: false, hasMore: false, error: false });
  const cursor = useRef(null);
  const busy = useRef(false);
  const more = useRef(false); // mirrors state.hasMore for loadMore()
  const run = useRef(0); // bumped per type: later answers for an earlier type are dropped

  useEffect(() => {
    if (!ADMIN_SOURCES[type]) return;
    const src = ADMIN_SOURCES[type];
    cursor.current = null;
    busy.current = false;
    more.current = false;
    const me = ++run.current;
    let alive = true;
    const live = () => alive && run.current === me;
    const fresh = { type, rows: [], total: null, loadingMore: false, hasMore: false, error: false };
    const update = fn => setState(st => fn(st.type === type ? st : fresh));

    // counted on the server (no documents downloaded), over the same field the list is ordered by
    getCountFromServer(query(collection(db, src.col), orderBy(src.date)))
      .then(c => { if (live()) update(st => ({ ...st, total: c.data().count })); })
      .catch(err => console.error(`Failed to count ${type} results:`, err));

    fetchAdminPage(type, null)
      .then(({ rows, last, hasMore }) => {
        if (!live()) return;
        cursor.current = last;
        more.current = hasMore;
        update(st => ({ ...st, rows, hasMore, loaded: true }));
      })
      .catch(err => {
        console.error(`Failed to fetch ${type} results:`, err);
        if (live()) update(st => ({ ...st, error: true, loaded: true }));
      });
    return () => { alive = false; };
  }, [type]);

  const loadMore = useCallback(() => {
    if (busy.current || !more.current) return;
    busy.current = true;
    const me = run.current;
    const same = () => run.current === me;
    setState(st => ({ ...st, loadingMore: true, error: false }));
    fetchAdminPage(type, cursor.current)
      .then(({ rows, last, hasMore }) => {
        if (!same()) return;
        cursor.current = last;
        more.current = hasMore;
        setState(st => ({ ...st, rows: [...st.rows, ...rows], hasMore, loadingMore: false }));
      })
      .catch(err => {
        console.error(`Failed to fetch more ${type} results:`, err);
        if (same()) setState(st => ({ ...st, loadingMore: false, error: true }));
      })
      .finally(() => { if (same()) busy.current = false; });
  }, [type]);

  if (!ADMIN_SOURCES[type]) return { rows: [], total: 0, loading: false, loadingMore: false, hasMore: false, error: false, loadMore };
  if (state.type !== type) return { rows: [], total: null, loading: true, loadingMore: false, hasMore: false, error: false, loadMore };
  const { loaded, ...rest } = state;
  return { ...rest, loading: !loaded, loadMore };
}

/* Every result of the students whose name, email or username contains `term`.
   `tooMany` is the number of matching students when there are more than
   ADMIN_SEARCH_MAX_STUDENTS (then nothing is read: the term is too broad). */
export function useAdminResultsSearch(type, term) {
  const q = (term || '').trim().toLowerCase();
  const key = ADMIN_SOURCES[type] && q ? `${type}\n${q}` : '';
  const [done, setDone] = useState({ key: '', rows: [], tooMany: 0, error: false });

  useEffect(() => {
    if (!key) return;
    const src = ADMIN_SOURCES[type];
    let cancelled = false;
    (async () => {
      try {
        const users = await loadUsers();
        const ids = [];
        users.forEach((u, uid) => {
          if ([u.name, u.email, u.username].some(v => (v || '').toLowerCase().includes(q))) ids.push(uid);
        });
        if (ids.length > ADMIN_SEARCH_MAX_STUDENTS) {
          if (!cancelled) setDone({ key, rows: [], tooMany: ids.length, error: false });
          return;
        }
        let rows = [];
        if (ids.length) {
          const snap = await getDocs(query(collection(db, src.col), where('userId', 'in', ids)));
          rows = snap.docs.map(d => ({ id: d.id, type, ...d.data() }));
          await decorateAdminRows(type, rows);
          rows.sort(byNewest);
        }
        if (!cancelled) setDone({ key, rows, tooMany: 0, error: false });
      } catch (err) {
        console.error(`Failed to search ${type} results:`, err);
        if (!cancelled) setDone({ key, rows: [], tooMany: 0, error: true });
      }
    })();
    return () => { cancelled = true; };
  }, [key, type, q]);

  if (!key) return { rows: [], loading: false, tooMany: 0, error: false };
  if (done.key !== key) return { rows: [], loading: true, tooMany: 0, error: false };
  return { rows: done.rows, loading: false, tooMany: done.tooMany, error: done.error };
}

/* ─── Result URL mappings ─── */
export function getResultUrl(type, resultId) {
  const urls = {
    listening: `/pages/mock/listening/result/?id=${resultId}`,
    reading: `/pages/mock/reading/result/?id=${resultId}`,
    writing: `/pages/mock/writing/result/?id=${resultId}`,
    fullmock: `/pages/mock/full/result/?id=${resultId}`,
  };
  return urls[type] || '#';
}

// Reading and listening open as the mock, or with mode 'analyse' as
// practice (see TestModeDialog).
export function getTestUrl(type, testId, mode) {
  const analyse = mode === 'analyse' ? '&mode=analyse' : '';
  const urls = {
    listening: `/pages/mock/listening/test?testId=${testId}${analyse}`,
    reading: `/pages/mock/reading/test?testId=${testId}${analyse}`,
    writing: `/pages/mock/writing/test?testId=${testId}`,
    fullmock: `/pages/mock/full/fullMock?testId=${testId}`,
  };
  return urls[type] || '#';
}

/* The score of a result in a few words. `band` is null when the test has none:
   writing that was not checked, and a test that was not done to the end. A
   full mock's band covers its two marked parts. `label` is the band as shown:
   under 10 of 40 it is "<4.0", because the result page says "Below 4.0" there
   (3.5 is only used for counting). `partial` says what is missing. */
export function describeScore(result, aiBands) {
  const shown = (band, detail, partial = '') => ({ band, detail, partial, label: band === null ? '' : band.toFixed(1) });
  if (isEmptyResult(result)) return shown(null, '', 'No answers');
  if (result.type === 'fullmock') {
    const { listening, reading, both } = fullmockBands(result);
    const detail = [listening !== null && `Listening ${listening.toFixed(1)}`, reading !== null && `Reading ${reading.toFixed(1)}`]
      .filter(Boolean).join(' · ');
    return shown(both, detail, both === null ? 'Unfinished' : '');
  }
  if (result.type === 'writing') {
    return shown(aiBands?.get(result.id) ?? null, `${result.totalWordCount || 0} words`);
  }
  const [sitting] = sittingsOf(result);
  const cover = coverageOf(sitting);
  if (!cover.complete) {
    const name = PART_NAME[result.type];
    return shown(null, `${sitting.score}/${cover.questions}`, `${cover.parts.length} of ${cover.of} ${name}s`);
  }
  const band = convertToIELTS(sitting.score, sitting.total, result.type);
  const out = shown(band, `${sitting.score}/${sitting.total}`);
  return band < 4 ? { ...out, label: '<4.0' } : out;
}

/* ─── Hook: Target Score ─── */
export function useTargetScore(userId, userEmail) {
  const [target, setTarget] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userEmail) return;
    let cancelled = false;

    (async () => {
      try {
        const q = query(collection(db, 'userTargets'), where('email', '==', userEmail));
        const snap = await getDocs(q);
        if (!snap.empty) {
          if (!cancelled) {
            setTarget(snap.docs[0].data().target);
            setLoading(false);
          }
        } else {
          if (!cancelled) {
            setTarget(null);
            setLoading(false);
          }
        }
      } catch (err) {
        console.error('Failed to fetch target score:', err);
        if (!cancelled) {
          setTarget(null);
          setLoading(false);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [userEmail]);

  const saveTargetScore = async (newTarget) => {
    if (!userEmail) return false;
    try {
      const q = query(collection(db, 'userTargets'), where('email', '==', userEmail));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const docRef = doc(db, 'userTargets', snap.docs[0].id);
        await setDoc(docRef, { email: userEmail, target: parseFloat(newTarget) }, { merge: true });
      } else {
        const newDocRef = doc(collection(db, 'userTargets'));
        await setDoc(newDocRef, { email: userEmail, target: parseFloat(newTarget) });
      }
      setTarget(parseFloat(newTarget));
      return true;
    } catch (err) {
      console.error("Error saving target score", err);
      return false;
    }
  };

  return { target, saveTargetScore, loading };
}

/* The overall band of an AI-marked writing test, counted from its criteria:
   feedback saved before functions/writingBands.js holds the model's own
   arithmetic, which sometimes rounded up. Same rules as that file. */
export function aiOverallBand(feedback) {
  const band = (task, keys) => {
    const marks = keys.map(key => task?.[key]);
    if (!marks.every(m => typeof m === 'number')) return task?.score ?? null;
    return Math.floor((marks.reduce((a, b) => a + b, 0) / marks.length) * 2) / 2;
  };
  const one = band(feedback?.task1, ['TA', 'CC', 'LR', 'GRA']);
  const two = band(feedback?.task2, ['TR', 'CC', 'LR', 'GRA']);
  if (typeof one !== 'number' || typeof two !== 'number') return feedback?.overall ?? null;
  return Math.round(((one + two * 2) / 3) * 2) / 2;
}
