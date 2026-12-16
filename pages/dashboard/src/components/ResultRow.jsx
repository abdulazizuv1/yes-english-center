import { ChevronRight } from 'lucide-react';
import { describeScore, formatType, getResultUrl } from '../hooks/useResults';
import { isPractice, resultDate } from '../hooks/progress';
import { secondsOf } from '../hooks/coverage';
import SkillIcon from './SkillIcon';
import './ResultRow.css';

const day = (d) => d?.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) ?? 'No date';

/** One of the student's own results: what it was, when, and its band. */
export default function ResultRow({ result, aiBands }) {
    const { band, detail, label, partial } = describeScore(result, aiBands);
    const note = result.type === 'fullmock' ? 'Listening + Reading' : result.type === 'writing' ? 'AI check' : 'Band';

    const minutes = Math.round(secondsOf(result) / 60);
    const sub = [day(resultDate(result)), detail, minutes > 0 && `${minutes} min`].filter(Boolean).join(' · ');

    return (
        <a href={getResultUrl(result.type, result.id)} className="rrow">
            <SkillIcon type={result.type} />
            <span className="rrow-main">
                <span className="rrow-title">
                    {result.displayTitle || formatType(result.type)}
                    {isPractice(result) && <span className="rrow-tag">Practice</span>}
                </span>
                <span className="rrow-sub">{sub}</span>
            </span>
            <span className="rrow-band">
                {band === null ? <span className="rrow-none">{partial || 'Not checked'}</span> : (
                    <>
                        <strong>{label}</strong>
                        <small>{note}</small>
                    </>
                )}
            </span>
            <ChevronRight size={16} className="rrow-arrow" aria-hidden="true" />
        </a>
    );
}
