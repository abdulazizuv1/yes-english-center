import { useMemo, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Line } from 'react-chartjs-2';
import { Chart as ChartJS, LinearScale, PointElement, LineElement, Tooltip } from 'chart.js';
import { useProgress, useTargetScore } from '../hooks/useResults';
import { LEVEL_WINDOW, SKILLS, SKILL_NAMES, isPractice } from '../hooks/progress';
import { isEmptyResult } from '../hooks/coverage';
import { questionReport } from '../hooks/mistakes';
import { Skeleton } from './Skeleton';
import ResultRow from './ResultRow';
import Activity from './Activity';
import QuestionTypes from './QuestionTypes';
import '../pages/Home.css';
import './StudentProgress.css';

ChartJS.register(LinearScale, PointElement, LineElement, Tooltip);

const PAGE = 20;
const MOCK = '#1763e1';
const PRACTICE = '#64748b';
const INK = '#475569';

const shortDay = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const fullDay = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/* One skill over time. Mock results are the line; analyse-mode results are
   hollow dots beside it, so practice never reads as exam progress. */
function BandChart({ skill, summary, target }) {
    const { marks } = summary;
    const { data, options } = useMemo(() => {
        const point = (m, i) => ({ x: i, y: m.band, mark: m });
        const all = marks.map(point);
        const bands = [...marks.map((m) => m.band), ...(target ? [target] : [])];
        const last = marks.length - 1;
        return {
            data: {
                datasets: [
                    {
                        label: 'Mock', data: all.filter((p) => !p.mark.practice),
                        borderColor: MOCK, backgroundColor: MOCK, borderWidth: 2, tension: 0,
                        pointRadius: marks.length > 40 ? 3 : 5, pointHoverRadius: 7, pointBorderColor: '#fff', pointBorderWidth: 2,
                    },
                    {
                        label: 'Practice', data: all.filter((p) => p.mark.practice), showLine: false,
                        borderColor: PRACTICE, backgroundColor: '#fff',
                        pointRadius: marks.length > 40 ? 3 : 4, pointHoverRadius: 6, pointBorderWidth: 2,
                    },
                    ...(target ? [{
                        label: 'Target', data: [{ x: -0.4, y: target }, { x: last + 0.4, y: target }],
                        borderColor: '#0f172a', borderWidth: 1.5, borderDash: [5, 5], pointRadius: 0, pointHitRadius: 0, pointHoverRadius: 0,
                    }] : []),
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                parsing: false,
                interaction: { mode: 'nearest', axis: 'x', intersect: false },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        filter: (item) => Boolean(item.raw.mark),
                        displayColors: false,
                        backgroundColor: '#0f2340', padding: 12, cornerRadius: 10,
                        titleFont: { family: 'Montserrat', size: 15, weight: '700' },
                        bodyFont: { family: 'Montserrat', size: 13 },
                        callbacks: {
                            title: ([item]) => (item ? `Band ${item.raw.y.toFixed(1)}` : ''),
                            label: ({ raw }) => [
                                raw.mark.result.displayTitle || SKILL_NAMES[skill],
                                `${fullDay(raw.mark.date)} · ${raw.mark.practice ? 'Practice' : 'Mock'}`,
                            ],
                        },
                    },
                },
                scales: {
                    y: {
                        type: 'linear',
                        min: Math.max(0, Math.floor(Math.min(...bands)) - 0.5),
                        max: Math.min(9, Math.ceil(Math.max(...bands)) + 0.5),
                        ticks: { stepSize: 0.5, autoSkip: true, color: INK, font: { family: 'Montserrat', size: 13 }, callback: (v) => v.toFixed(1) },
                        grid: { color: '#e8eef7' },
                        border: { display: false },
                    },
                    x: {
                        type: 'linear', min: -0.4, max: last + 0.4,
                        afterBuildTicks: (axis) => {
                            const step = Math.max(1, Math.ceil(marks.length / 8));
                            axis.ticks = marks.map((_, i) => ({ value: i })).filter((t) => (last - t.value) % step === 0);
                        },
                        ticks: { autoSkip: false, maxRotation: 0, color: INK, font: { family: 'Montserrat', size: 13 }, callback: (v) => (marks[v] ? shortDay(marks[v].date) : '') },
                        grid: { display: false },
                        border: { color: '#cbd5e1' },
                    },
                },
            },
        };
    }, [marks, skill, target]);

    const hasPractice = marks.some((m) => m.practice);
    return (
        <>
            <div className="pg-chart">
                <Line
                    data={data}
                    options={options}
                    role="img"
                    aria-label={`${SKILL_NAMES[skill]} bands over ${marks.length} results. Every result is in the list below.`}
                />
            </div>
            <div className="pg-legend">
                <span><i className="key-mock" /> Mock</span>
                {hasPractice && <span><i className="key-practice" /> Practice, not counted</span>}
                {target && <span><i className="key-target" /> Target {target.toFixed(1)}</span>}
            </div>
        </>
    );
}

const FILTERS = [
    ['all', 'All'],
    ['listening', 'Listening'],
    ['reading', 'Reading'],
    ['writing', 'Writing'],
    ['fullmock', 'Full Mock'],
];

function History({ results, aiBands }) {
    const [type, setType] = useState('all');
    const [kind, setKind] = useState('any');
    const [shown, setShown] = useState(PAGE);

    const rows = results.filter((r) => (type === 'all' || r.type === type)
        && (kind === 'any' || isPractice(r) === (kind === 'practice')));
    const hasPractice = results.some(isPractice);
    const pick = (set) => (value) => { set(value); setShown(PAGE); };

    return (
        <section className="home-card">
            <div className="card-head">
                <h3>All results</h3>
                <span className="pg-count">{rows.length} {rows.length === 1 ? 'test' : 'tests'}</span>
            </div>
            <div className="pg-filters">
                <div className="seg" role="group" aria-label="Type of test">
                    {FILTERS.map(([value, label]) => (
                        <button key={value} type="button" aria-pressed={type === value} onClick={() => pick(setType)(value)}>{label}</button>
                    ))}
                </div>
                {hasPractice && (
                    <select value={kind} onChange={(e) => pick(setKind)(e.target.value)} aria-label="Mock or practice">
                        <option value="any">Mock and practice</option>
                        <option value="mock">Mock only</option>
                        <option value="practice">Practice only</option>
                    </select>
                )}
            </div>
            {rows.length === 0 ? <p className="home-empty">No results of this kind yet.</p> : (
                <div className="home-results">
                    {rows.slice(0, shown).map((r) => <ResultRow key={`${r.type}-${r.id}`} result={r} aiBands={aiBands} />)}
                </div>
            )}
            {rows.length > shown && (
                <button type="button" className="pg-more" onClick={() => setShown((n) => n + PAGE)}>
                    Show {Math.min(PAGE, rows.length - shown)} more
                </button>
            )}
        </section>
    );
}

/* ─── speed ─── */

const EXAM_READING_PACE = 90; // 60 minutes for 40 questions

function Speed({ results }) {
    // no question types needed here, so nothing has to be loaded
    const { pace } = useMemo(() => questionReport(results.filter((r) => !isEmptyResult(r)), new Map()), [results]);
    const rows = ['reading', 'listening'].flatMap((s) => [['mock', 'Mock'], ['practice', 'Practice']]
        .filter(([kind]) => pace[s][kind])
        .map(([kind, label]) => ({ key: `${s}-${kind}`, name: SKILL_NAMES[s], label, skill: s, ...pace[s][kind] })));
    const reading = pace.reading.mock;

    return (
        <section className="home-card">
            <div className="card-head"><h3>Speed</h3></div>
            {rows.length === 0 ? <p className="home-empty">The time of each new Reading and Listening test is measured and appears here.</p> : (
                <>
                    <table className="pg-speed">
                        <thead><tr><th scope="col">Test</th><th scope="col">Whole test</th><th scope="col">Each question</th></tr></thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.key}>
                                    <th scope="row">{r.name} <span>{r.label}</span></th>
                                    <td>{r.minutes === null ? '–' : `${r.minutes} min`}</td>
                                    <td>{r.perQuestion} sec</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <p className="card-note">
                        The Reading exam gives {EXAM_READING_PACE} seconds for each question.
                        {reading && (reading.perQuestion > EXAM_READING_PACE
                            ? ` At ${reading.perQuestion} seconds the last questions would not be reached.`
                            : ` At ${reading.perQuestion} seconds there is time left to check the answers.`)}
                    </p>
                </>
            )}
        </section>
    );
}

/* ─── how often ─── */

function weeksOf(activity, count = 8) {
    const monday = new Date();
    monday.setHours(12, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return Array.from({ length: count }, (_, i) => {
        const start = new Date(monday);
        start.setDate(start.getDate() - 7 * (count - 1 - i));
        let tests = 0;
        for (let d = 0; d < 7; d++) {
            const day = new Date(start);
            day.setDate(day.getDate() + d);
            tests += activity[day.toLocaleDateString('en-CA')] || 0;
        }
        return { start, tests };
    });
}

function Weeks({ activity }) {
    const weeks = weeksOf(activity);
    const most = Math.max(1, ...weeks.map((w) => w.tests));
    const average = weeks.slice(0, -1).reduce((n, w) => n + w.tests, 0) / (weeks.length - 1);
    return (
        <section className="home-card">
            <div className="card-head">
                <h3>Tests each week</h3>
                <span className="pg-count">{average.toFixed(1)} on average</span>
            </div>
            <ol className="pg-weeks">
                {weeks.map((w, i) => (
                    <li key={w.start.getTime()} title={`Week of ${shortDay(w.start)}: ${w.tests} ${w.tests === 1 ? 'test' : 'tests'}`}>
                        <b>{w.tests}</b>
                        <i style={{ height: `${(w.tests / most) * 100}%` }} />
                        <span>{i === weeks.length - 1 ? 'This week' : shortDay(w.start)}</span>
                    </li>
                ))}
            </ol>
        </section>
    );
}

/* ─── the three views ─── */

function Overview({ results, aiBands, progress, target, base }) {
    const { state } = useLocation(); // Home opens the skill that was clicked
    const [picked, setPicked] = useState(state?.skill || null);
    // otherwise the skill with the most to show
    const skill = picked || [...SKILLS].sort((a, b) => progress.skills[b].marks.length - progress.skills[a].marks.length)[0];
    const summary = progress.skills[skill];
    const unchecked = skill === 'writing' ? results.filter((r) => r.type === 'writing' && !isEmptyResult(r) && !aiBands.has(r.id)).length : 0;

    return (
        <>
            <section className="home-card">
                <div className="card-head">
                    <div className="seg" role="group" aria-label="Skill">
                        {SKILLS.map((s) => (
                            <button key={s} type="button" aria-pressed={skill === s} onClick={() => setPicked(s)}>{SKILL_NAMES[s]}</button>
                        ))}
                    </div>
                </div>
                <dl className="pg-facts">
                    <div>
                        <dt>Level now</dt>
                        <dd>{summary.level?.toFixed(1) ?? '–'}</dd>
                    </div>
                    <div>
                        <dt>Best mock</dt>
                        <dd>{summary.best?.toFixed(1) ?? '–'}</dd>
                    </div>
                    <div>
                        <dt>{skill === 'writing' ? 'Checked tests' : 'Whole mocks'}</dt>
                        <dd>{summary.examCount}</dd>
                    </div>
                    {skill !== 'writing' && (
                        <div>
                            <dt>Whole practice tests</dt>
                            <dd>{summary.practiceCount}</dd>
                        </div>
                    )}
                </dl>

                {summary.marks.length === 0 ? (
                    <div className="pg-empty">
                        <p>{skill === 'writing'
                            ? (unchecked > 0 ? `${unchecked} Writing ${unchecked === 1 ? 'test has' : 'tests have'} no AI check yet. The band appears here after the check.` : 'No Writing tests yet.')
                            : `No whole ${SKILL_NAMES[skill]} test yet. A band needs answers in every ${skill === 'reading' ? 'passage' : 'part'}.`}</p>
                        {base === '/progress' && !unchecked && <Link className="card-link" to={`/${skill}`}>Choose a test</Link>}
                    </div>
                ) : <BandChart skill={skill} summary={summary} target={target} />}

                <p className="card-note">
                    {skill === 'writing'
                        ? `The level is the average of the last ${LEVEL_WINDOW} AI-checked tests.${unchecked ? ` ${unchecked} more ${unchecked === 1 ? 'test is' : 'tests are'} not checked.` : ''}`
                        : `The level is the average of the last ${LEVEL_WINDOW} whole mocks, full mocks included. Unfinished and empty tests are left out.`}
                </p>
            </section>

            <div className="pg-pair">
                <Weeks activity={progress.activity} />
                <Speed results={results} />
            </div>
            <Activity activity={progress.activity} />
        </>
    );
}

const VIEWS = [
    ['', 'Overview'],
    ['questions', 'Question types'],
    ['results', 'All results'],
];

/** Everything about one student's tests. The student sees it as My Progress,
    an admin opens the same views from the Statistics page. */
export default function StudentProgress({ userId, email, base, view = '' }) {
    const { results, aiBands, progress, loading, error } = useProgress(userId, email);
    const { target } = useTargetScore(userId, email);

    if (loading) {
        return (
            <>
                <Skeleton variant="card" height={420} />
                <Skeleton variant="card" height={300} />
            </>
        );
    }
    if (error) {
        return (
            <div className="home-card home-error" role="alert">
                <h3>The results could not be loaded</h3>
                <p>Check the internet connection and try again. Nothing is lost.</p>
                <button type="button" className="home-retry" onClick={() => window.location.reload()}>Try again</button>
            </div>
        );
    }

    return (
        <>
            <nav className="pg-tabs" aria-label="Progress">
                {VIEWS.map(([path, label]) => (
                    <NavLink key={path} end to={path ? `${base}/${path}` : base}>{label}</NavLink>
                ))}
            </nav>
            {view === 'questions' ? <QuestionTypes results={results} />
                : view === 'results' ? <History results={results} aiBands={aiBands} />
                    : <Overview results={results} aiBands={aiBands} progress={progress} target={target} base={base} />}
        </>
    );
}
