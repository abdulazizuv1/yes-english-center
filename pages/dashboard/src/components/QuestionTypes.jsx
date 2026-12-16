import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useQuestionReport } from '../hooks/useQuestionReport';
import { MIN_QUESTIONS, REASONS, TYPE_TIPS, answerText } from '../hooks/mistakes';
import { PART_NAME } from '../hooks/coverage';
import { SKILL_NAMES } from '../hooks/progress';
import { getResultUrl } from '../hooks/useResults';
import { Skeleton } from './Skeleton';
import './QuestionTypes.css';

const SHOWN_MISTAKES = 4;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const topReasons = (reasons) => Object.entries(reasons).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
const partName = (p) => `${PART_NAME[p.skill] === 'part' ? 'Part' : 'Passage'} ${p.part}`;

/* The share of right answers as a bar with its number beside it. */
export function Accuracy({ value, tone = '' }) {
    return (
        <span className={`acc ${tone}`}>
            <span className="acc-track" aria-hidden="true"><i style={{ width: `${value}%` }} /></span>
            <b>{value}%</b>
        </span>
    );
}

function Ranked({ title, types, tone, onOpen }) {
    return (
        <section className={`qt-side ${tone}`}>
            <h3>{title}</h3>
            <ol>
                {types.map((t) => (
                    <li key={t.key}>
                        <button type="button" onClick={() => onOpen(t.key)}>
                            <span className="qt-side-name">{t.name}<small>{SKILL_NAMES[t.skill]}, {t.correct} of {t.total} right</small></span>
                            <strong>{t.accuracy}%</strong>
                        </button>
                    </li>
                ))}
            </ol>
        </section>
    );
}

function TypeRow({ t, tone, open, onToggle }) {
    const [all, setAll] = useState(false);
    const reasons = topReasons(t.reasons);
    const mistakes = all ? t.mistakes : t.mistakes.slice(0, SHOWN_MISTAKES);
    return (
        <li className="qt-row" id={`qt-${t.key}`}>
            <button type="button" className="qt-head" aria-expanded={open} onClick={onToggle}>
                <span className="qt-name">{t.name}<small>{SKILL_NAMES[t.skill]}, {plural(t.total, 'question')} in {plural(t.sittings, 'test')}</small></span>
                <Accuracy value={t.accuracy} tone={tone} />
                <span className="qt-trend">
                    {!t.enough ? 'Too few to judge'
                        : t.trend === null || Math.abs(t.trend) < 3 ? 'No clear change'
                            : t.trend > 0 ? <b className="up">Up {t.trend} points</b> : <b className="down">Down {-t.trend} points</b>}
                </span>
                <ChevronDown size={20} aria-hidden="true" />
            </button>
            {open && (
                <div className="qt-detail">
                    <div>
                        <h4>How to solve them</h4>
                        <ul className="qt-tips">{TYPE_TIPS[t.type].map((tip) => <li key={tip}>{tip}</li>)}</ul>
                        {reasons.length > 0 && (
                            <>
                                <h4>Where the {plural(t.total - t.correct, 'mark')} went</h4>
                                <p className="qt-why">{reasons.map(([k, n]) => `${REASONS[k].name}: ${n}`).join(', ')}.</p>
                            </>
                        )}
                    </div>
                    <div>
                        <h4>Latest mistakes</h4>
                        {mistakes.length === 0 ? <p className="qt-why">{t.correct === t.total ? 'None.' : 'Only empty answers.'}</p> : (
                            <ul className="qt-mistakes">
                                {mistakes.map((m) => (
                                    <li key={`${m.result.id}-${m.number}-${answerText(m.user)}`}>
                                        <a href={getResultUrl(m.result.type, m.result.id)}>
                                            <span className="qt-where">{m.result.displayTitle || SKILL_NAMES[m.skill]}, question {m.number}</span>
                                            <span className="qt-pair"><s>{answerText(m.user)}</s><b>{answerText(m.expected)}</b></span>
                                            {m.reason !== 'other' && <span className="qt-reason">{REASONS[m.reason].name}</span>}
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {t.mistakes.length > SHOWN_MISTAKES && (
                            <button type="button" className="qt-all" onClick={() => setAll((v) => !v)}>
                                {all ? 'Show fewer' : `Show ${t.mistakes.length - SHOWN_MISTAKES} more`}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </li>
    );
}

export default function QuestionTypes({ results }) {
    const [skill, setSkill] = useState('all');
    const { report, loading, error } = useQuestionReport(results, skill);
    const [open, setOpen] = useState(undefined); // undefined: the weakest type is open

    if (loading) return <><Skeleton variant="card" height={240} /><Skeleton variant="card" height={420} /></>;
    if (error || !report) {
        return (
            <div className="home-card home-error" role="alert">
                <h3>The question types could not be loaded</h3>
                <p>Check the internet connection and reload the page.</p>
                <button type="button" className="home-retry" onClick={() => window.location.reload()}>Reload</button>
            </div>
        );
    }

    const { weakest, strongest, types, reasons, wrong, parts } = report;
    const opened = open === undefined ? weakest[0]?.key : open;
    const show = (key) => {
        setOpen(key);
        // after the row has opened
        setTimeout(() => document.getElementById(`qt-${key}`)?.scrollIntoView({
            behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center',
        }), 0);
    };
    const toneOf = (key) => (weakest.some((t) => t.key === key) ? 'low' : strongest.some((t) => t.key === key) ? 'high' : '');

    return (
        <>
            <div className="seg qt-skill" role="group" aria-label="Skill">
                {[['all', 'Both'], ['listening', 'Listening'], ['reading', 'Reading']].map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={skill === value} onClick={() => { setSkill(value); setOpen(undefined); }}>{label}</button>
                ))}
            </div>

            {types.length === 0 ? (
                <div className="home-card"><p className="home-empty">No {skill === 'all' ? 'Reading or Listening' : SKILL_NAMES[skill]} test with answers yet. The weakest and strongest question types appear here after the first one.</p></div>
            ) : (
                <>
                    {weakest.length > 0 && (
                        <div className="qt-sides">
                            <Ranked title="Weakest question types" types={weakest} tone="low" onOpen={show} />
                            {strongest.length > 0 && <Ranked title="Strongest question types" types={strongest} tone="high" onOpen={show} />}
                        </div>
                    )}

                    <section className="home-card">
                        <div className="card-head"><h3>All question types, weakest first</h3></div>
                        <ul className="qt-list">
                            {types.map((t) => (
                                <TypeRow key={t.key} t={t} tone={toneOf(t.key)} open={opened === t.key} onToggle={() => setOpen(opened === t.key ? null : t.key)} />
                            ))}
                        </ul>
                        <p className="card-note">
                            Mock and practice tests both count. Empty tests, and passages or parts that were not started, do not. A type needs {MIN_QUESTIONS} questions to be ranked.
                        </p>
                    </section>

                    <div className="qt-columns">
                        <section className="home-card">
                            <div className="card-head">
                                <h3>Why marks were lost</h3>
                                <span className="pg-count">{plural(wrong, 'mark')}</span>
                            </div>
                            {wrong === 0 ? <p className="home-empty">No marks lost.</p> : (
                                <ul className="qt-reasons">
                                    {topReasons(reasons).map(([key, n]) => (
                                        <li key={key}>
                                            <span className="qt-reason-head"><b>{REASONS[key].name}</b><span>{n}</span></span>
                                            <span className="acc-track" aria-hidden="true"><i style={{ width: `${(n / wrong) * 100}%` }} /></span>
                                            <p>{REASONS[key].tip}</p>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                        <section className="home-card">
                            <div className="card-head"><h3>Right answers by {skill === 'listening' ? 'part' : skill === 'reading' ? 'passage' : 'part and passage'}</h3></div>
                            <ul className="qt-parts">
                                {parts.map((p) => (
                                    <li key={`${p.skill}${p.part}`}>
                                        <span>{skill === 'all' ? `${SKILL_NAMES[p.skill]} ${partName(p).toLowerCase()}` : partName(p)}</span>
                                        <Accuracy value={p.accuracy} />
                                    </li>
                                ))}
                            </ul>
                        </section>
                    </div>
                </>
            )}
        </>
    );
}
