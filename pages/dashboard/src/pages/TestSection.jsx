import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTests, useResultsByTest, describeScore, getTestUrl, getResultUrl, displayTestName } from '../hooks/useResults';
import { isPractice } from '../hooks/progress';
import { sittingNote } from '../hooks/sittings';
import { TestListSkeleton } from '../components/Skeleton';
import SkillIcon from '../components/SkillIcon';
import TestModeDialog from '../components/TestModeDialog';
import './TestSection.css';

// tests that open as a mock or in analyse mode
const HAS_MODES = new Set(['reading', 'listening']);

const TYPE_MAP = {
    listening: { title: 'Listening Tests', time: '30 minutes, 40 questions' },
    reading: { title: 'Reading Tests', time: '60 minutes, 40 questions' },
    writing: { title: 'Writing Tests', time: '60 minutes, 2 tasks' },
    fullmock: { title: 'Full Mock Tests', time: '3 hours, the whole test in one sitting' },
};

const FILTERS = [['all', 'All'], ['todo', 'Not done'], ['done', 'Done']];

/** The result a card shows: the latest whole mock, else the latest mock, else practice. */
const resultToShow = (attempts) => attempts?.find((r) => !isPractice(r) && !describeScore(r).partial)
    || attempts?.find((r) => !isPractice(r)) || attempts?.[0] || null;

function TestCard({ test, type, userId, attempts, aiBands, upNext }) {
    const [choosing, setChoosing] = useState(false);  // mock or analyse?
    const title = displayTestName(test, type);
    const result = resultToShow(attempts);
    const open = type === 'fullmock' ? null
        : sittingNote(type, userId, test.id, 'mock') || sittingNote(type, userId, test.id, 'analyse');

    const start = () => {
        if (HAS_MODES.has(type)) setChoosing(true);
        else window.location.href = getTestUrl(type, test.id);
    };

    let score = null;
    if (result) {
        const { band, detail, label, partial } = describeScore(result, aiBands);
        score = { band, label, partial, detail: isPractice(result) ? `${detail} · practice` : type === 'fullmock' && band !== null ? 'Listening + Reading' : detail };
    }

    // the dialog sits beside the card, not in it: a click inside it must not
    // reach the card's own click handler
    return (
        <>
            <article className={`test-card ${upNext ? 'up-next' : ''}`}>
                <button type="button" className="test-card-open" onClick={start}>
                    <SkillIcon type={type} />
                    <span className="test-card-info">
                        <span className="test-card-title">{title}</span>
                        {open ? <span className="test-card-note open">{open}</span>
                            : upNext ? <span className="test-card-note next">Up next</span>
                                : <span className="test-card-note">{result ? 'Take it again' : 'Not done yet'}</span>}
                    </span>
                    <ArrowRight size={18} className="test-card-arrow" aria-hidden="true" />
                </button>
                {test.description && <p className="test-card-desc">{test.description}</p>}
                {score && (
                    <a className="test-card-result" href={getResultUrl(type, result.id)} aria-label={`Result of ${title}`}>
                        <Check size={16} strokeWidth={3} aria-hidden="true" />
                        <span className="test-card-band">{score.band === null ? score.partial || 'Done' : `Band ${score.label}`}</span>
                        <span className="test-card-detail">{score.detail}</span>
                        <span className="test-card-see">See result</span>
                    </a>
                )}
            </article>
            {choosing && (
                <TestModeDialog type={type} test={{ id: test.id, title }} onClose={() => setChoosing(false)} />
            )}
        </>
    );
}

export default function TestSection() {
    const { type } = useParams();
    // keyed: the filter starts again on each kind of test
    return <TestList key={type} type={type} />;
}

function TestList({ type }) {
    const { user } = useAuth();
    const { tests, loading, error: listError } = useTests(type);
    const { byTest, aiBands, loading: resultsLoading, error } = useResultsByTest(user?.uid, type);
    const [filter, setFilter] = useState('all');
    const meta = TYPE_MAP[type] || { title: 'Tests', time: '' };

    const isDone = (test) => byTest.has(test.id);
    const doneCount = tests.filter(isDone).length;
    const nextId = doneCount > 0 ? tests.find((t) => !isDone(t))?.id : null;
    const visible = tests.filter((t) => filter === 'all' || isDone(t) === (filter === 'done'));
    const ready = !loading && !resultsLoading;

    return (
        <div className="test-section page-enter">
            <div className="test-section-header">
                <SkillIcon type={type} size="lg" />
                <div className="test-section-title">
                    <h2>{meta.title}</h2>
                    <p>{meta.time}</p>
                </div>
                {ready && !error && tests.length > 0 && (
                    <div className="test-progress">
                        <span><strong>{doneCount}</strong> of {tests.length} done</span>
                        <span className="test-progress-track"><span style={{ width: `${(doneCount / tests.length) * 100}%` }} /></span>
                    </div>
                )}
            </div>

            {ready && !error && doneCount > 0 && (
                <div className="test-filter" role="group" aria-label="Show tests">
                    {FILTERS.map(([value, label]) => (
                        <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
                            {label}
                        </button>
                    ))}
                </div>
            )}
            {error && !listError && <p className="test-error" role="alert">Your results could not be loaded, so finished tests are not marked. The tests still open.</p>}

            {!ready ? (
                <TestListSkeleton />
            ) : listError ? (
                <p className="test-error" role="alert">The tests could not be loaded. Check the internet connection and refresh the page.</p>
            ) : tests.length === 0 ? (
                <p className="test-empty">No tests available yet. Check back soon!</p>
            ) : visible.length === 0 ? (
                <p className="test-empty">You have done every test here.</p>
            ) : (
                <div className="test-list">
                    {visible.map((test) => (
                        <TestCard
                            key={test.id}
                            test={test}
                            type={type}
                            userId={user?.uid}
                            attempts={byTest.get(test.id)}
                            aiBands={aiBands}
                            upNext={test.id === nextId}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
