import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Bar } from 'react-chartjs-2';
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip } from 'chart.js';
import { Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { daysAgo, useCenterStats } from '../hooks/useCenterStats';
import { useOnline } from '../hooks/usePresence';
import { loadUsers } from '../hooks/useResults';
import { REASONS } from '../hooks/mistakes';
import { SKILLS, SKILL_NAMES } from '../hooks/progress';
import { PART_NAME } from '../hooks/coverage';
import { Accuracy } from '../components/QuestionTypes';
import { Skeleton } from '../components/Skeleton';
import './Home.css';
import '../components/StudentProgress.css';
import './AdminStats.css';

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip);

const PERIODS = [7, 30, 90];
const STUDENTS_PAGE = 25;
const MOCK = '#1763e1';
const PRACTICE = '#9a7bf0';
const INK = '#475569';
const MODES = { mock: 'mock', analyse: 'practice', fullmock: 'full mock' };

const lastSeen = (ms) => {
    if (!ms) return '–';
    const days = daysAgo(ms);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
};

/* ─── online now ─── */

function Online({ names }) {
    const { people, now, error } = useOnline();
    // staff have the dashboard open too, but they are not the answer to "who is studying"
    const students = (people || []).filter((p) => names?.get(p.uid)?.role === 'student');
    const testing = students.filter((p) => p.place === 'test').sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0));
    const browsing = students.filter((p) => p.place !== 'test');
    const practising = testing.filter((p) => p.mode === 'analyse').length;

    return (
        <section className="online" aria-live="polite">
            <div className="online-count">
                <strong>{error || !people || !names ? '–' : students.length}</strong>
                <h2>{students.length === 1 ? 'student' : 'students'} online now</h2>
                {error ? <p>This starts working after the new Firestore rules are deployed.</p>
                    : people && names && (
                        <p>{testing.length === 0 ? 'Nobody is in a test.'
                            : `${testing.length} in a test: ${practising} in practice, ${testing.length - practising} in a mock.`}</p>
                    )}
            </div>
            {testing.length + browsing.length > 0 && (
                <ul className="online-list">
                    {[...testing, ...browsing].map((p) => (
                        <li key={p.uid}>
                            <Link to={`/admin/students/${p.uid}`}>
                                <b>{names.get(p.uid).name}</b>
                                <span>{p.place === 'test'
                                    ? `${SKILL_NAMES[p.type] || 'Test'} ${MODES[p.mode] || ''}, ${PART_NAME[p.type] || 'task'} ${p.part}`
                                    : 'In the dashboard'}</span>
                                {p.place === 'test' && p.startedAt && <span>Started {Math.max(1, Math.round((now - p.startedAt) / 60000))} min ago</span>}
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

/* ─── tests per day ─── */

function TestsPerDay({ perDay }) {
    const { data, options } = useMemo(() => ({
        data: {
            labels: perDay.map((d) => d.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })),
            datasets: [
                { label: 'Mock', data: perDay.map((d) => d.mock), backgroundColor: MOCK, borderColor: '#fff', borderWidth: { top: 1 }, maxBarThickness: 26 },
                { label: 'Practice', data: perDay.map((d) => d.practice), backgroundColor: PRACTICE, borderColor: '#fff', borderWidth: { bottom: 1 }, borderRadius: { topLeft: 4, topRight: 4 }, maxBarThickness: 26 },
            ],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: '#0f2340', padding: 12, cornerRadius: 10, boxPadding: 4,
                    titleFont: { family: 'Montserrat', size: 14, weight: '700' },
                    bodyFont: { family: 'Montserrat', size: 13 },
                    footerFont: { family: 'Montserrat', size: 13, weight: '500' },
                    callbacks: {
                        footer: ([item]) => {
                            const n = perDay[item.dataIndex].students;
                            return `${n} ${n === 1 ? 'student' : 'students'}`;
                        },
                    },
                },
            },
            scales: {
                x: { stacked: true, grid: { display: false }, border: { color: '#cbd5e1' }, ticks: { color: INK, maxRotation: 0, autoSkipPadding: 18, font: { family: 'Montserrat', size: 13 } } },
                y: { stacked: true, beginAtZero: true, grid: { color: '#e8eef7' }, border: { display: false }, ticks: { color: INK, precision: 0, maxTicksLimit: 6, font: { family: 'Montserrat', size: 13 } } },
            },
        },
    }), [perDay]);
    const total = perDay.reduce((n, d) => n + d.mock + d.practice, 0);

    return (
        <section className="home-card">
            <div className="card-head">
                <h3>Tests each day</h3>
                <div className="pg-legend st-legend">
                    <span><i className="st-key mock" /> Mock</span>
                    <span><i className="st-key practice" /> Practice</span>
                </div>
            </div>
            <div className="st-chart">
                <Bar data={data} options={options} role="img" aria-label={`${total} tests over ${perDay.length} days, mock and practice`} />
            </div>
        </section>
    );
}

/* ─── averages ─── */

function Averages({ stats }) {
    return (
        <section className="home-card st-averages">
            <div className="card-head"><h3>Average band</h3></div>
            <dl>
                {SKILLS.map((s) => {
                    const { band, tests } = stats.averages[s];
                    return (
                        <div key={s}>
                            <dt>{SKILL_NAMES[s]}<small>{tests} {s === 'writing' ? 'AI check' : 'whole mock'}{tests === 1 ? '' : 's'}</small></dt>
                            <dd>{band === null ? '–' : band.toFixed(1)}</dd>
                        </div>
                    );
                })}
            </dl>
            <p className="card-note">
                Only mocks with answers in all 4 parts or all 3 passages. {stats.unfinished} unfinished {stats.unfinished === 1 ? 'mock is' : 'mocks are'} left out.
            </p>
        </section>
    );
}

/* ─── hardest question types ─── */

function HardestTypes({ reports }) {
    const [skill, setSkill] = useState('reading');
    const report = reports[skill];
    const types = report.types.filter((t) => t.enough);
    const weak = new Set(report.weakest.map((t) => t.key));
    const causes = Object.entries(report.reasons).filter(([key, n]) => n > 0 && key !== 'other').sort((a, b) => b[1] - a[1]).slice(0, 3);

    return (
        <section className="home-card">
            <div className="card-head">
                <h3>Question types, worst first</h3>
                <div className="seg" role="group" aria-label="Skill">
                    {['reading', 'listening'].map((s) => (
                        <button key={s} type="button" aria-pressed={skill === s} onClick={() => setSkill(s)}>{SKILL_NAMES[s]}</button>
                    ))}
                </div>
            </div>
            {types.length === 0 ? <p className="home-empty">No {SKILL_NAMES[skill]} tests in this period.</p> : (
                <>
                    <ul className="st-types">
                        {types.map((t) => (
                            <li key={t.key}>
                                <span>{t.name}<small>{t.total.toLocaleString('en-US')} answers</small></span>
                                <Accuracy value={t.accuracy} tone={weak.has(t.key) ? 'low' : ''} />
                            </li>
                        ))}
                    </ul>
                    <p className="card-note">
                        The share of right answers, mock and practice together.
                        {causes.length > 0 && ` Marks are most often lost through: ${causes.map(([key, n]) => `${REASONS[key].name.toLowerCase()} (${n.toLocaleString('en-US')})`).join(', ')}.`}
                    </p>
                </>
            )}
        </section>
    );
}

/* ─── every student ─── */

const SORTS = {
    last: ['Last test', (a, b) => (b.last || 0) - (a.last || 0)],
    tests: ['Most tests', (a, b) => b.tests - a.tests],
    high: ['Highest band', (a, b) => (b.overall ?? -1) - (a.overall ?? -1)],
    low: ['Lowest band', (a, b) => (a.overall ?? 99) - (b.overall ?? 99)],
    name: ['Name', (a, b) => a.name.localeCompare(b.name)],
};

function Students({ students, days }) {
    const [term, setTerm] = useState('');
    const [sort, setSort] = useState('last');
    const [group, setGroup] = useState('active');
    const [shown, setShown] = useState(STUDENTS_PAGE);

    const active = students.filter((s) => s.tests > 0).length;
    const wanted = term.trim().toLowerCase();
    const rows = students
        // a search looks through everybody, whichever group is open
        .filter((s) => (wanted ? `${s.name} ${s.email} ${s.username}`.toLowerCase().includes(wanted) : (group === 'active') === (s.tests > 0)))
        .sort(SORTS[sort][1]);
    const pick = (set) => (value) => { set(value); setShown(STUDENTS_PAGE); };

    return (
        <section className="home-card">
            <div className="card-head"><h3>Students</h3></div>
            <div className="pg-filters">
                <div className="seg" role="group" aria-label="Which students">
                    <button type="button" aria-pressed={!wanted && group === 'active'} onClick={() => { setTerm(''); pick(setGroup)('active'); }}>Active ({active})</button>
                    <button type="button" aria-pressed={!wanted && group === 'silent'} onClick={() => { setTerm(''); pick(setGroup)('silent'); }}>No tests in {days} days ({students.length - active})</button>
                </div>
                <label className="st-search">
                    <Search size={18} aria-hidden="true" />
                    <input type="search" placeholder="Name or email" aria-label="Find a student" value={term} onChange={(e) => pick(setTerm)(e.target.value)} />
                </label>
                <select value={sort} onChange={(e) => pick(setSort)(e.target.value)} aria-label="Sort by">
                    {Object.entries(SORTS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
                </select>
            </div>
            {rows.length === 0 ? <p className="home-empty">{wanted ? `Nobody matches “${term.trim()}”.` : 'Nobody here.'}</p> : (
                <div className="st-scroll">
                    <table className="st-table">
                        <thead>
                            <tr>
                                <th scope="col">Student</th>
                                <th scope="col">Last test</th>
                                <th scope="col" className="num">Tests</th>
                                <th scope="col" className="num">Listening</th>
                                <th scope="col" className="num">Reading</th>
                                <th scope="col" className="num">Writing</th>
                                <th scope="col">Weakest question type</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.slice(0, shown).map((s) => (
                                <tr key={s.uid}>
                                    <th scope="row"><Link to={`/admin/students/${s.uid}`}>{s.name}<small>{s.email !== s.name ? s.email : ''}</small></Link></th>
                                    <td>{lastSeen(s.last)}</td>
                                    <td className="num">{s.tests}</td>
                                    {SKILLS.map((skill) => <td key={skill} className="num">{s.levels[skill]?.toFixed(1) ?? '–'}</td>)}
                                    <td>{s.weakest ? `${s.weakest.name}, ${s.weakest.accuracy}%` : '–'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {rows.length > shown && (
                <button type="button" className="pg-more" onClick={() => setShown((n) => n + STUDENTS_PAGE)}>
                    Show {Math.min(STUDENTS_PAGE, rows.length - shown)} more
                </button>
            )}
            <p className="card-note">Bands and question types are from the last {days} days. Open a student to see everything.</p>
        </section>
    );
}

/* ─── the page ─── */

function useNames(enabled) {
    const [names, setNames] = useState(null);
    useEffect(() => {
        if (enabled) loadUsers().then(setNames).catch((err) => console.error('Could not load the users:', err));
    }, [enabled]);
    return names;
}

export default function AdminStats() {
    const { isAdmin } = useAuth();
    const [days, setDays] = useState(30);
    const { stats, reports, loading, error } = useCenterStats(days, isAdmin);
    const names = useNames(isAdmin);

    if (!isAdmin) return <Navigate to="/" replace />;

    return (
        <div className="home">
            <div className="pg-head">
                <h1 className="pg-title">Statistics</h1>
                <div className="seg" role="group" aria-label="Period">
                    {PERIODS.map((n) => <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}>{n} days</button>)}
                </div>
            </div>

            <Online names={names} />

            {loading ? (
                <>
                    <Skeleton variant="card" height={130} />
                    <Skeleton variant="card" height={360} />
                    <Skeleton variant="card" height={480} />
                </>
            ) : error || !stats ? (
                <div className="home-card home-error" role="alert">
                    <h3>The statistics could not be loaded</h3>
                    <p>Check the internet connection and reload the page.</p>
                    <button type="button" className="home-retry" onClick={() => window.location.reload()}>Reload</button>
                </div>
            ) : (
                <>
                    <dl className="home-card st-facts">
                        <div><dt>Active students</dt><dd>{stats.active}<small>of {stats.students.length}</small></dd></div>
                        <div><dt>Tests done</dt><dd>{stats.total}<small>{stats.practice} practice</small></dd></div>
                        <div><dt>Tests per active student</dt><dd>{stats.active ? (stats.total / stats.active).toFixed(1) : '–'}</dd></div>
                        <div><dt>Today</dt><dd>{stats.today.tests}<small>by {stats.today.students} {stats.today.students === 1 ? 'student' : 'students'}</small></dd></div>
                    </dl>
                    <div className="st-columns">
                        <TestsPerDay perDay={stats.perDay} />
                        <Averages stats={stats} />
                    </div>
                    <HardestTypes reports={reports} />
                    <Students key={days} students={stats.students} days={days} />
                </>
            )}
        </div>
    );
}
