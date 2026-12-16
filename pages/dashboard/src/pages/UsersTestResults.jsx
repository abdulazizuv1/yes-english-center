import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Navigate, Link } from 'react-router-dom';
import { useAdminResults, useAdminResultsSearch, ADMIN_PAGE_SIZE, getResultUrl, convertToIELTS, getBandClass, formatType, aiOverallBand } from '../hooks/useResults';
import { ClipboardList, Headphones, BookOpen, PenTool, FileText, Bot, ArrowLeft, Search, ArrowRight, ChevronDown } from 'lucide-react';
import './UsersTestResults.css';

const TEST_TYPES = [
    { type: 'listening', icon: Headphones, color: '#8b5cf6', desc: 'All student listening results' },
    { type: 'reading', icon: BookOpen, color: '#3b82f6', desc: 'All student reading results' },
    { type: 'writing', icon: PenTool, color: '#10b981', desc: 'All student writing results' },
    { type: 'fullmock', icon: FileText, color: '#f59e0b', desc: 'All student full mock results' },
    { type: 'aifeedback', icon: Bot, color: '#7c3aed', desc: 'All student AI writing feedback' },
];

function formatTypeAdmin(type) {
    if (type === 'aifeedback') return 'AI Feedback';
    return formatType(type);
}

const AVATAR_COLORS = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ec4899'];

function getAvatarColor(name) {
    const idx = (name || '').charCodeAt(0) % AVATAR_COLORS.length;
    return AVATAR_COLORS[idx];
}

function formatDate(result) {
    const d = result.createdAt?.toDate ? result.createdAt.toDate() : (result.submittedAt?.toDate ? result.submittedAt.toDate() : null);
    if (!d) return '—';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getScoreBadge(result) {
    if (result.type === 'fullmock') {
        const band = result.overallBand || 'N/A';
        return { text: `Band ${band}`, cls: getBandClass(band) };
    }
    if (result.type === 'writing') {
        return { text: `${result.totalWordCount || 0} words`, cls: 'band-writing' };
    }
    const band = convertToIELTS(result.score || 0, result.total || 40, result.type);
    return { text: `${result.score || 0}/${result.total || 40} • Band ${band}`, cls: getBandClass(band) };
}

/* Waits until typing pauses, so search does not read Firestore on every key. */
function useDebounced(value, ms) {
    const [v, setV] = useState(value);
    useEffect(() => {
        const t = setTimeout(() => setV(value), ms);
        return () => clearTimeout(t);
    }, [value, ms]);
    return v;
}

function ResultRow({ type, r }) {
    const studentName = r.name || r.email || 'Unknown';
    const avatar = (
        <div className="utr-result-avatar" style={{ background: getAvatarColor(studentName) }}>
            {studentName[0].toUpperCase()}
        </div>
    );
    const info = (
        <div className="utr-result-info">
            <span className="utr-result-name">{studentName}</span>
            {r.email && r.name && r.email !== r.name && <span className="utr-result-email">{r.email}</span>}
        </div>
    );

    if (type === 'aifeedback') {
        const overall = aiOverallBand(r.feedback) ?? '—';
        const badgeCls = overall !== '—' ? getBandClass(overall) : 'band-writing';
        return (
            <a href={`/pages/ai-feedback/?id=${r.submissionId}`} className="utr-result-item glass-card">
                {avatar}
                {info}
                <span className="utr-result-test">AI Writing Feedback</span>
                <span className={`utr-result-score ${badgeCls}`}>Band {overall}</span>
                <span className="utr-result-date">{formatDate(r)}</span>
                <ArrowRight size={16} className="utr-result-arrow" />
            </a>
        );
    }

    const badge = getScoreBadge(r);
    return (
        <a href={getResultUrl(type, r.id)} className="utr-result-item glass-card">
            {avatar}
            {info}
            <span className="utr-result-test">{r.displayTitle || formatType(type)}</span>
            <span className={`utr-result-score ${badge.cls}`}>{badge.text}</span>
            <span className="utr-result-date">{formatDate(r)}</span>
            <ArrowRight size={16} className="utr-result-arrow" />
        </a>
    );
}

/* The newest ADMIN_PAGE_SIZE results, then "Show more" for the next ones.
   Typing a name or email searches that student's results instead. */
function ResultsList({ type }) {
    const [search, setSearch] = useState('');
    const term = useDebounced(search.trim(), 350);
    const page = useAdminResults(type);
    const found = useAdminResultsSearch(type, term);
    // how many search results are shown; starts again at one page for each new term
    const [shownFor, setShownFor] = useState({ term: '', n: ADMIN_PAGE_SIZE });
    const shown = shownFor.term === term ? shownFor.n : ADMIN_PAGE_SIZE;

    const searching = term !== '';
    const typing = search.trim() !== term;
    const loading = searching ? found.loading : page.loading;
    const rows = searching ? found.rows.slice(0, shown) : page.rows;
    const hasMore = searching ? found.rows.length > shown : page.hasMore;
    const remaining = searching
        ? found.rows.length - shown
        : (page.total != null ? page.total - page.rows.length : ADMIN_PAGE_SIZE);
    const nextCount = Math.max(1, Math.min(ADMIN_PAGE_SIZE, remaining));
    const showMore = searching ? () => setShownFor({ term, n: shown + ADMIN_PAGE_SIZE }) : page.loadMore;
    const failed = searching ? found.error : page.error;

    let countText = '';
    if (typing) {
        countText = '';
    } else if (searching) {
        if (!found.loading && !found.tooMany) countText = `${found.rows.length} result${found.rows.length !== 1 ? 's' : ''}`;
    } else if (!page.loading) {
        countText = page.total != null
            ? `Showing ${rows.length} of ${page.total.toLocaleString('en-US')}`
            : `Showing ${rows.length}`;
    }

    const emptyText = searching
        ? (found.tooMany
            ? `${found.tooMany} students match “${term}” — type more of the name or email`
            : `No results for “${term}”`)
        : (type === 'aifeedback' ? 'No AI feedback submissions yet' : 'No test results yet');

    return (
        <>
            <div className="utr-toolbar">
                <div className="search-box">
                    <Search size={18} />
                    <input
                        placeholder="Search by name or email..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                    />
                </div>
                <span className="utr-result-count">{countText}</span>
            </div>

            {loading || (typing && search.trim() !== '') ? (
                <div className="utr-loading">
                    <div className="spinner-sm" />
                    {searching || search.trim() ? 'Searching...' : 'Loading results...'}
                </div>
            ) : rows.length === 0 ? (
                <div className="utr-empty glass-card">
                    <span className="utr-empty-icon">{failed ? '⚠️' : '📭'}</span>
                    <p>{failed ? 'Could not load the results. Check the connection and try again.' : emptyText}</p>
                </div>
            ) : (
                <>
                    <div className="utr-results-list">
                        {rows.map(r => <ResultRow key={r.id} type={type} r={r} />)}
                    </div>
                    {failed && <p className="utr-more-error">Could not load more results. Try again.</p>}
                    {hasMore && (
                        <button
                            type="button"
                            className="utr-more-btn"
                            onClick={showMore}
                            disabled={!searching && page.loadingMore}
                        >
                            {!searching && page.loadingMore
                                ? <><span className="spinner-sm" /> Loading...</>
                                : <><ChevronDown size={16} /> Show {nextCount} more</>}
                        </button>
                    )}
                </>
            )}
        </>
    );
}

export default function UsersTestResults() {
    const { isAdmin } = useAuth();
    const [selectedType, setSelectedType] = useState(null);

    if (!isAdmin) return <Navigate to="/" replace />;

    return (
        <div className="utr-page page-enter">
            <div className="utr-header">
                <ClipboardList size={28} className="utr-icon" />
                <div>
                    <h2>Users Test Results</h2>
                    <p>{selectedType ? `All ${formatTypeAdmin(selectedType)} results` : 'View all student test results'}</p>
                </div>
            </div>

            {!selectedType ? (
                <>
                    <h3 className="utr-section-title">📋 Select Test Type</h3>
                    <div className="utr-type-grid">
                        {TEST_TYPES.map(({ type, icon: Icon, color, desc }) => (
                            <div
                                key={type}
                                className="utr-type-card glass-card"
                                onClick={() => setSelectedType(type)}
                            >
                                <div className="utr-type-card-icon" style={{ background: color }}>
                                    <Icon size={24} color="#fff" />
                                </div>
                                <h4>{formatTypeAdmin(type)}</h4>
                                <p>{desc}</p>
                            </div>
                        ))}
                    </div>
                </>
            ) : (
                <>
                    <button className="utr-back-btn" onClick={() => setSelectedType(null)}>
                        <ArrowLeft size={16} /> Back to test types
                    </button>
                    <ResultsList key={selectedType} type={selectedType} />
                </>
            )}
        </div>
    );
}
