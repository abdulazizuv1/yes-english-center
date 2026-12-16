/* Tests begun on this computer and not handed in yet. The test pages keep a
   sitting in localStorage (pages/mock/{reading,listening,writing}/components/
   session.js and full/flow.js); here it is only read, to offer "Continue". */
const GAP_MS = 1000;            // listening: silence between recording files (audio.js)
const CHECK_MS = 2 * 60 * 1000; // listening: checking time after the recording
const STALE_MS = 7 * 24 * 60 * 60 * 1000; // older than a week: no longer offered on Home

function parse(key) {
    try {
        return JSON.parse(localStorage.getItem(key) || 'null');
    } catch {
        return null;
    }
}

/** ms left in a mock sitting, or null when that cannot be told */
function mockTimeLeft(type, s) {
    if (type !== 'listening') return s.pausedAt || !s.deadline ? null : s.deadline - Date.now();
    const d = s.durations || [];
    if (s.anchor == null || !d.length || d.some((x) => !(x > 0))) return null;
    const total = d.reduce((sum, x) => sum + x * 1000, 0) + (d.length - 1) * GAP_MS + CHECK_MS;
    return total - (Date.now() - s.anchor);
}

function noteOf(type, s, mode) {
    if (s.finished) return 'Answers waiting to be sent';
    if (type === 'fullmock') return 'In progress';
    if (mode === 'analyse') {
        const mins = Math.floor((s.elapsed || 0) / 60000);
        return mins > 0 ? `In progress · ${mins} min spent` : 'In progress';
    }
    const left = mockTimeLeft(type, s);
    if (left === null) return 'In progress';
    return left > 0 ? `In progress · ${Math.ceil(left / 60000)} min left` : 'Time is up';
}

/** "In progress · 23 min left" for one test, or null when it was not begun */
export function sittingNote(type, uid, testId, mode) {
    if (!uid || !testId) return null;
    const s = parse(`ielts-${type}:v2:${uid}:${testId}${mode === 'analyse' ? ':analyse' : ''}`);
    return s?.startedAt ? noteOf(type, s, mode) : null;
}

/** Every unfinished sitting of this student, the latest first. */
export function openSittings(uid) {
    if (!uid) return [];
    const out = [];
    let keys = [];
    try { keys = Object.keys(localStorage); } catch { return out; }
    for (const key of keys) {
        const m = key.match(/^ielts-(reading|listening|writing|fullmock):v\d+:([^:]+):(.+?)(:analyse)?$/);
        if (!m || m[2] !== uid) continue;
        const [, type, , testId, analyse] = m;
        if (type !== 'fullmock' && testId.startsWith('fullmock-')) continue; // a part of a full mock: the full mock itself is listed
        const s = parse(key);
        if (!s?.startedAt || Date.now() - s.startedAt > STALE_MS) continue;
        // a full mock's progress is created when its page opens, before the PIN
        if (type === 'fullmock' && !s.pinOk && s.stage === 'listening') continue;
        const mode = analyse ? 'analyse' : 'mock';
        out.push({ type, testId, mode, startedAt: s.startedAt, note: noteOf(type, s, mode) });
    }
    return out.sort((a, b) => b.startedAt - a.startedAt);
}
