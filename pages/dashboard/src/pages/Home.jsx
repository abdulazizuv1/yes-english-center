import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { Pencil } from 'lucide-react';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useProgress, useTargetScore, fallbackTitle, getResultUrl, getTestUrl } from '../hooks/useResults';
import { LEVEL_WINDOW, SKILLS, SKILL_NAMES } from '../hooks/progress';
import { openSittings } from '../hooks/sittings';
import { todayString } from '../hooks/useStudyPlan';
import { useQuestionReport } from '../hooks/useQuestionReport';
import { TYPE_TIPS, answerText } from '../hooks/mistakes';
import { HomeSkeleton, Skeleton } from '../components/Skeleton';
import Activity from '../components/Activity';
import ResultRow from '../components/ResultRow';
import SkillIcon from '../components/SkillIcon';
import TestModeDialog from '../components/TestModeDialog';
import './Home.css';

const RECENT = 5;
const TARGETS = [4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0];

/** The daily plan's tasks for today and the days left to the exam (read once; the plan page keeps it live). */
function useTodayTasks(userId) {
    const [state, setState] = useState({ loading: true, tasks: [], examDays: null });
    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        getDoc(doc(db, 'studyPlans', userId))
            .then((snap) => {
                const today = todayString();
                const plan = snap.exists() ? snap.data() : null;
                const day = plan?.days?.find((d) => d.date === today);
                const examDays = plan?.examDate ? Math.round((new Date(`${plan.examDate}T00:00`) - new Date(`${today}T00:00`)) / 86400000) : null;
                if (!cancelled) setState({ loading: false, tasks: day?.tasks ?? [], examDays });
            })
            .catch((err) => {
                console.error('Could not read the daily plan:', err);
                if (!cancelled) setState({ loading: false, tasks: [], examDays: null });
            });
        return () => { cancelled = true; };
    }, [userId]);
    return state;
}

/* The one thing to do now: finish what is open, then today's plan, then a
   skill with no level yet, then the weakest one. */
function pickNextStep({ sitting, tasks, progress, results }) {
    if (sitting) {
        return {
            type: sitting.type,
            kicker: 'Continue where you stopped',
            title: fallbackTitle(sitting.type, sitting.testId),
            note: sitting.mode === 'analyse' ? `Analyse mode · ${sitting.note}` : sitting.note,
            cta: 'Continue',
            href: getTestUrl(sitting.type, sitting.testId, sitting.mode),
        };
    }

    const pending = tasks.filter((t) => t.status === 'pending' && t.type !== 'rest');
    const task = pending.find((t) => t.kind === 'site') || pending[0];
    if (task) {
        const onSite = task.kind === 'site' && task.testId;
        return {
            type: SKILL_NAMES[task.type] ? task.type : 'fullmock',
            kicker: "Today's plan",
            title: task.title,
            note: [task.minutes > 0 && `About ${task.minutes} min`, pending.length > 1 && `${pending.length} tasks left today`]
                .filter(Boolean).join(' · '),
            cta: onSite ? 'Start' : 'Open plan',
            test: onSite ? { type: task.type, id: task.testId, title: task.title } : null,
            to: onSite ? null : '/plan',
        };
    }

    const { skills, missing, weakest, overall } = progress;
    const unchecked = skills.writing.level === null && results.find((r) => r.type === 'writing' && r.totalWordCount > 0);
    if (unchecked && (missing.length === 1 || results[0] === unchecked)) {
        return {
            type: 'writing',
            kicker: 'Next step',
            title: `Get a band for ${unchecked.displayTitle || 'your Writing test'}`,
            note: 'Open the result and ask for the AI check',
            cta: 'Open result',
            href: getResultUrl('writing', unchecked.id),
        };
    }
    if (overall === null) {
        return {
            type: 'listening', kicker: 'Start here', title: 'Take your first mock test',
            note: 'About 30 minutes. It shows your level straight away', cta: 'Choose a test', to: '/listening',
        };
    }
    if (missing.length) {
        const skill = missing[0];
        return {
            type: skill, kicker: 'Next step', title: `Take a ${SKILL_NAMES[skill]} mock test`,
            note: skill === 'writing' ? 'Then ask for the AI check to get your band' : `Finish every ${skill === 'reading' ? 'passage' : 'part'} to get your ${SKILL_NAMES[skill]} band`, cta: 'Choose a test', to: `/${skill}`,
        };
    }
    if (weakest) {
        return {
            type: weakest, kicker: 'Next step', title: `Practise ${SKILL_NAMES[weakest]}`,
            note: `Your lowest skill now: ${skills[weakest].level.toFixed(1)}`, cta: 'Choose a test', to: `/${weakest}`,
        };
    }
    return {
        type: 'fullmock', kicker: 'Next step', title: 'Take a full mock test',
        note: 'Your skills are level. See how they hold up in one sitting', cta: 'Choose a test', to: '/fullmock',
    };
}

function NextStep({ step }) {
    const [choosing, setChoosing] = useState(false);
    const hasModes = step.test && (step.test.type === 'reading' || step.test.type === 'listening');

    return (
        <div className="next-step">
            <SkillIcon type={step.type} size="lg" />
            <div className="next-text">
                <span className="next-kicker">{step.kicker}</span>
                <h3>{step.title}</h3>
                {step.note && <p>{step.note}</p>}
            </div>
            {step.to ? <Link className="next-cta" to={step.to}>{step.cta}</Link>
                : hasModes ? <button type="button" className="next-cta" onClick={() => setChoosing(true)}>{step.cta}</button>
                    : <a className="next-cta" href={step.href || getTestUrl(step.test.type, step.test.id)}>{step.cta}</a>}
            {choosing && <TestModeDialog type={step.test.type} test={step.test} onClose={() => setChoosing(false)} />}
        </div>
    );
}

/* ─── the hero: this student's own way to the target ─── */

const BANDS_IN_WORDS = { 0.5: 'Half a band', 1: 'One band', 1.5: 'One and a half bands', 2: 'Two bands' };

function heroWords({ overall, history, target, examDays }) {
    if (overall === null) {
        return {
            title: ['Your first band', 'is one test away'],
            text: 'A Listening mock takes about 30 minutes and shows where you stand.',
        };
    }
    const first = history[0];
    const climbed = overall - first.overall;
    const since = first.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    const story = climbed > 0
        ? `You have climbed from ${first.overall.toFixed(1)} to ${overall.toFixed(1)} since ${since}.`
        : `You are at ${overall.toFixed(1)} now.`;
    const exam = examDays > 0 ? ` ${examDays} ${examDays === 1 ? 'day' : 'days'} until your exam.` : '';
    if (!target) return { title: ['Your level', `is ${overall.toFixed(1)}`], text: `${climbed > 0 ? `${story} ` : ''}Set a target band and see your way to it.${exam}` };
    const gap = target - overall;
    if (gap <= 0) return { title: ['You reached', `your ${target.toFixed(1)}`], text: `${story} Set a higher target and keep going.${exam}` };
    return { title: [BANDS_IN_WORDS[gap] || `${gap.toFixed(1)} bands`, `to your ${target.toFixed(1)}`], text: `${story}${exam}` };
}

const MAX_POINTS = 12;

/* Every point is a real mock result: the overall level after it. The dashed
   stretch is what is left to the target; with no target yet it leads up and
   out, and once the target is reached there is none. */
function Climb({ history, target: wanted }) {
    const points = history.slice(-MAX_POINTS);
    const level = points[points.length - 1]?.overall;
    const reached = wanted && level >= wanted;
    const target = reached ? null : wanted;
    const bands = [...points.map((p) => p.overall), ...(target ? [target] : [])];
    const low = bands.length ? Math.min(...bands) : 0;
    const span = bands.length ? Math.max(1, Math.max(...bands) - low) : 1;
    const end = reached ? 92 : 70;
    const place = points.map((p, i) => ({
        ...p,
        x: points.length === 1 ? 30 : 4 + (i / (points.length - 1)) * (end - 4),
        y: 82 - ((p.overall - low) / span) * 58,
    }));
    const now = place[place.length - 1];
    const goal = target ? { x: 92, y: 82 - ((target - low) / span) * 58 } : null;
    const ahead = goal || (reached || !now ? null : { x: 98, y: Math.max(8, now.y - 40) });

    // a smooth line that never dips below or rises above its points
    const curve = (list) => list.map((p, i) => {
        if (!i) return `M${p.x},${p.y}`;
        const mid = (list[i - 1].x + p.x) / 2;
        return `C${mid},${list[i - 1].y} ${mid},${p.y} ${p.x},${p.y}`;
    }).join(' ');

    if (!now) {
        return (
            <div className="climb" aria-hidden="true">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none"><path className="climb-ahead" d="M4,84 C40,84 50,30 92,22" /></svg>
                {target && <span className="climb-goal" style={{ left: '92%', top: '22%' }}><b>{target.toFixed(1)}</b></span>}
            </div>
        );
    }

    return (
        <div
            className="climb" role="img"
            aria-label={`Your level after each mock test: ${points.map((p) => p.overall.toFixed(1)).join(', ')}${target ? `. Target ${target.toFixed(1)}` : ''}`}
        >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                <defs>
                    <linearGradient id="climb-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
                        <stop offset="1" stopColor="#fff" stopOpacity="0" />
                    </linearGradient>
                </defs>
                {place.length > 1 && (
                    <>
                        <path className="climb-fill" d={`${curve(place)} L${now.x},100 L${place[0].x},100 Z`} fill="url(#climb-fill)" />
                        <path className="climb-line" d={curve(place)} />
                    </>
                )}
                {ahead && <path className="climb-ahead" d={curve([now, ahead])} />}
            </svg>
            {place.slice(0, -1).map((p, i) => (
                <span key={i} className="climb-dot" style={{ left: `${p.x}%`, top: `${p.y}%` }} title={`${p.overall.toFixed(1)} on ${p.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`} />
            ))}
            <span className="climb-now" style={{ left: `${now.x}%`, top: `${now.y}%` }}><b>{now.overall.toFixed(1)}</b></span>
            {goal && <span className="climb-goal" style={{ left: `${goal.x}%`, top: `${goal.y}%` }}><b>{target.toFixed(1)}</b></span>}
        </div>
    );
}

function Hero({ progress, target, examDays, step, onTarget }) {
    const words = heroWords({ ...progress, target, examDays });
    return (
        <section className="hero">
            <div className="hero-words">
                <h1>{words.title[0]}<br />{words.title[1]}</h1>
                <p>{words.text}</p>
                <button type="button" className="hero-target" onClick={onTarget}>
                    <Pencil size={15} aria-hidden="true" /> {target ? 'Change target' : 'Set a target'}
                </button>
            </div>
            <Climb history={progress.history} target={target} />
            <NextStep step={step} />
        </section>
    );
}

/* ─── the three skills ─── */

function Spark({ marks }) {
    const list = marks.filter((m) => !m.practice).slice(-8);
    if (list.length < 2) return <span className="spark" aria-hidden="true" />;
    const bands = list.map((m) => m.band);
    const low = Math.min(...bands);
    const span = Math.max(1, Math.max(...bands) - low);
    const at = list.map((m, i) => [2 + (i / (list.length - 1)) * 96, 36 - ((m.band - low) / span) * 30]);
    return (
        <span className="spark" aria-hidden="true">
            <svg viewBox="0 0 100 40" preserveAspectRatio="none"><polyline points={at.map((p) => p.join(',')).join(' ')} /></svg>
            <i style={{ left: `${at[at.length - 1][0]}%`, top: `${(at[at.length - 1][1] / 40) * 100}%` }} />
        </span>
    );
}

function Skills({ progress }) {
    const { skills, weakest } = progress;
    return (
        <section className="home-card">
            <div className="skills">
                {SKILLS.map((s) => {
                    const { level, change, marks, counted } = skills[s];
                    return (
                        <Link key={s} className="skill" to={level === null ? `/${s}` : '/progress'} state={{ skill: s }}>
                            <span className="skill-name">
                                {SKILL_NAMES[s]}
                                {weakest === s && <span className="skill-tag">Work on this</span>}
                            </span>
                            <span className="skill-row">
                                <span className={`skill-band ${level === null ? 'none' : ''}`}>{level === null ? '–' : level.toFixed(1)}</span>
                                <Spark marks={marks} />
                            </span>
                            <span className="skill-note">
                                {level === null ? (s === 'writing' ? 'Write a test and ask for the AI check' : 'Finish a whole mock to get a band')
                                    : change > 0 ? <b className="up">Up {change.toFixed(1)} from the tests before</b>
                                        : change < 0 ? <b className="down">Down {Math.abs(change).toFixed(1)} from the tests before</b>
                                            : `From your last ${counted === 1 ? 'mock' : `${counted} mocks`}`}
                            </span>
                        </Link>
                    );
                })}
            </div>
            <p className="card-note">
                A band is the average of your last {LEVEL_WINDOW} whole mock tests; Writing uses the AI check. Analyse mode and unfinished tests are not counted.
            </p>
        </section>
    );
}

/* ─── the question type that costs the most ─── */

function Focus({ results }) {
    const { report, loading, error } = useQuestionReport(results);
    if (loading) return <section className="focus"><Skeleton variant="title" width="60%" /><Skeleton variant="card" height={180} style={{ marginTop: 18 }} /></section>;

    const worst = report?.weakest[0];
    if (error || !worst) {
        return (
            <section className="focus">
                <h3>Which questions cost you marks?</h3>
                <p className="focus-empty">
                    {error ? 'This could not be loaded. Reload the page to try again.'
                        : 'After a few Reading or Listening tests you will see your weakest and strongest question types here.'}
                </p>
            </section>
        );
    }
    const best = report.strongest[0];
    const slip = worst.mistakes[0];
    return (
        <section className="focus">
            <h3>Your weakest questions: {worst.name}</h3>
            <p className="focus-lead">
                You get {worst.accuracy}% of them right in {SKILL_NAMES[worst.skill]}. That is about {Math.max(1, Math.round(worst.lostPerTest))} lost
                {Math.round(worst.lostPerTest) > 1 ? ' marks' : ' mark'} in each test that has them.
            </p>
            {slip && (
                <a className="slip" href={getResultUrl(slip.result.type, slip.result.id)}>
                    <span className="slip-where">{slip.result.displayTitle}, question {slip.number}</span>
                    <span className="slip-pair"><span>You answered <s>{answerText(slip.user)}</s></span><span>Right answer <b>{answerText(slip.expected)}</b></span></span>
                </a>
            )}
            <p className="focus-tip">{TYPE_TIPS[worst.type][0]}</p>
            {best && <p className="focus-best">Your best: <b>{best.name}</b>, {best.accuracy}% right.</p>}
            <Link className="focus-link" to="/progress/questions">See all question types</Link>
        </section>
    );
}

function TargetDialog({ target, onPick, onClose }) {
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div className="target-overlay" onClick={onClose}>
            <div className="target-dialog" role="dialog" aria-modal="true" aria-labelledby="target-title" onClick={(e) => e.stopPropagation()}>
                <div className="card-head">
                    <h3 id="target-title">Your target band</h3>
                    <button type="button" className="target-close" onClick={onClose} aria-label="Close">×</button>
                </div>
                <div className="target-grid">
                    {TARGETS.map((score) => (
                        <button
                            key={score}
                            type="button"
                            className={target === score ? 'selected' : ''}
                            onClick={() => onPick(score)}
                        >
                            {score.toFixed(1)}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default function Home() {
    const { user } = useAuth();
    const { results, aiBands, progress, loading, error } = useProgress(user?.uid);
    const { target, saveTargetScore, loading: targetLoading } = useTargetScore(user?.uid, user?.email);
    const { tasks, examDays, loading: planLoading } = useTodayTasks(user?.uid);
    const [sitting] = useState(() => openSittings(user?.uid)[0] || null);
    const [choosingTarget, setChoosingTarget] = useState(false);

    if (loading || targetLoading || planLoading) return <HomeSkeleton />;

    if (error) {
        return (
            <div className="home-card home-error" role="alert">
                <h3>Your results could not be loaded</h3>
                <p>Check the internet connection and try again. Nothing is lost.</p>
                <button type="button" className="home-retry" onClick={() => window.location.reload()}>Try again</button>
            </div>
        );
    }

    return (
        <div className="home">
            <Hero
                progress={progress} target={target} examDays={examDays}
                step={pickNextStep({ sitting, tasks, progress, results })}
                onTarget={() => setChoosingTarget(true)}
            />
            <Skills progress={progress} />

            <div className="home-columns">
                <Focus results={results} />
                <Activity activity={progress.activity} />
            </div>

            <section className="home-card">
                <div className="card-head">
                    <h3>Recent results</h3>
                    {results.length > 0 && <Link className="card-link" to="/progress/results">See all {results.length}</Link>}
                </div>
                {results.length === 0 ? (
                    <p className="home-empty">Your results appear here after your first test.</p>
                ) : (
                    <div className="home-results">
                        {results.slice(0, RECENT).map((r) => <ResultRow key={r.id} result={r} aiBands={aiBands} />)}
                    </div>
                )}
            </section>

            {choosingTarget && (
                <TargetDialog
                    target={target}
                    onPick={(score) => { saveTargetScore(score); setChoosingTarget(false); }}
                    onClose={() => setChoosingTarget(false)}
                />
            )}
        </div>
    );
}
