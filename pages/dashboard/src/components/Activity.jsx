import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import './Activity.css';

/** More tests that day, deeper blue */
const activityStep = (count) => Math.min(count || 0, 4);

/** Days in a row with at least one test, up to today (or yesterday: today is not over). */
function streakOf(activity) {
    const day = new Date();
    const key = () => day.toLocaleDateString('en-CA');
    if (!activity[key()]) day.setDate(day.getDate() - 1);
    let n = 0;
    while (activity[key()]) { n += 1; day.setDate(day.getDate() - 1); }
    return n;
}

export default function Activity({ activity }) {
    const streak = streakOf(activity);
    const now = new Date();
    const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
    const today = now.toLocaleDateString('en-CA');
    const isCurrent = month.getFullYear() === now.getFullYear() && month.getMonth() === now.getMonth();
    const move = (by) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + by, 1));

    const { cells, total } = useMemo(() => {
        const y = month.getFullYear();
        const m = month.getMonth();
        const blanks = (new Date(y, m, 1).getDay() + 6) % 7; // weeks start on Monday
        const days = Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => {
            const key = new Date(y, m, i + 1).toLocaleDateString('en-CA');
            return { day: i + 1, key, count: activity[key] || 0 };
        });
        return { cells: [...Array(blanks).fill(null), ...days], total: days.reduce((n, d) => n + d.count, 0) };
    }, [month, activity]);

    return (
        <section className="home-card">
            <div className="card-head">
                <h3>{streak > 1 ? `${streak} days in a row` : 'Activity'}</h3>
                <div className="month-nav">
                    <button type="button" onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft size={18} /></button>
                    <span>{month.toLocaleString('en-GB', { month: 'long', year: 'numeric' })}</span>
                    <button type="button" onClick={() => move(1)} disabled={isCurrent} aria-label="Next month"><ChevronRight size={18} /></button>
                </div>
            </div>
            <div className="cal">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d} className="cal-head">{d}</span>)}
                {cells.map((c, i) => c ? (
                    <span
                        key={c.key}
                        className={`cal-day step-${activityStep(c.count)} ${c.key === today ? 'today' : ''}`}
                        title={`${c.count} ${c.count === 1 ? 'test' : 'tests'}`}
                    >
                        {c.day}
                    </span>
                ) : <span key={`blank-${i}`} />)}
            </div>
            <p className="card-note">{total === 0 ? 'No tests this month' : `${total} ${total === 1 ? 'test' : 'tests'} this month`}. A deeper blue means more tests that day.</p>
        </section>
    );
}
