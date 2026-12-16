import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Navigate, Link } from 'react-router-dom';
import { useAdminResults, useAdminResultsSearch, ADMIN_PAGE_SIZE, getResultUrl, describeScore, getBandClass, formatType, aiOverallBand } from '../hooks/useResults';
import { Search, ArrowRight, ChevronDown } from 'lucide-react';
import { isPractice } from '../hooks/progress';
import './Home.css';
import '../components/StudentProgress.css';
import './UsersTestResults.css';

const TEST_TYPES = ['listening', 'reading', 'writing', 'fullmock', 'aifeedback'];

function formatTypeAdmin(type) {
    if (type === 'aifeedback') return 'AI Feedback';
    return formatType(type);
}

function formatDate(result) {
    const d = result.createdAt?.toDate ? result.createdAt.toDate() : (result.submittedAt?.toDate ? result.submittedAt.toDate() : null);
    if (!d) return '—';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getScoreBadge(result) {
    const { band, detail, label, partial } = describeScore(result);
    if (result.type === 'writing') return { text: detail, cls: 'band-writing' };
    if (band === null) return { text: [detail, partial].filter(Boolean).join(', ') || 'No score', cls: 'band-none' };
    // a full mock's writing is not marked, so its band covers two parts of three
    return { text: result.type === 'fullmock' ? `L+R ${label}` : `${detail} • Band ${label}`, cls: getBandClass(band) };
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
    // the name opens the student's page, the rest of the row the result itself
    const info = (
        <span className="utr-result-info">
            {r.userId
                ? <Link className="utr-result-name" to={`/admin/students/${r.userId}`}>{studentName}</Link>
                : <span className="utr-result-name">{studentName}</span>}
            {r.email && r.name && r.email !== r.name && <span className="utr-result-email">{r.email}</span>}
        </span>
    );

    if (type === 'aifeedback') {
        const overall = aiOverallBand(r.feedback) ?? '—';
        const badgeCls = overall !== '—' ? getBandClass(overall) : 'band-writing';
        return (
            <li className="utr-result-item">
                {info}
                <a className="utr-result-test" href={`/pages/ai-feedback/?id=${r.submissionId}`}>AI Writing Feedback</a>
                <span className={`utr-result-score ${badgeCls}`}>Band {overall}</span>
                <span className="utr-result-date">{formatDate(r)}</span>
                <ArrowRight size={16} className="utr-result-arrow" aria-hidden="true" />
            </li>
        );
    }

    const badge = getScoreBadge(r);
    return (
        <li className="utr-result-item">
            {info}
            <a className="utr-result-test" href={getResultUrl(type, r.id)}>{r.displayTitle || formatType(type)}{isPractice(r) && <span className="utr-practice">Practice</span>}</a>
            <span className={`utr-result-score ${badge.cls}`}>{badge.text}</span>
            <span className="utr-result-date">{formatDate(r)}</span>
            <ArrowRight size={16} className="utr-result-arrow" aria-hidden="true" />
        </li>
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
                        type="search"
                        aria-label="Find a student"
                        placeholder="Student's name or email"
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
                <div className="utr-empty">
                    <p>{failed ? 'Could not load the results. Check the connection and try again.' : emptyText}</p>
                </div>
            ) : (
                <>
                    <ul className="utr-results-list">
                        {rows.map(r => <ResultRow key={r.id} type={type} r={r} />)}
                    </ul>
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
    const [type, setType] = useState('listening');

    if (!isAdmin) return <Navigate to="/" replace />;

    return (
        <div className="home">
            <div className="pg-head">
                <h1 className="pg-title">Test results</h1>
                <Link className="card-link" to="/admin/stats">Statistics</Link>
            </div>
            <div className="pg-tabs" role="group" aria-label="Type of test">
                {TEST_TYPES.map((t) => (
                    <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}>{formatTypeAdmin(t)}</button>
                ))}
            </div>
            <section className="home-card">
                <ResultsList key={type} type={type} />
            </section>
        </div>
    );
}
