import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { daysAgo, useStudent } from '../hooks/useCenterStats';
import { useProgress, useTargetScore } from '../hooks/useResults';
import { resultDate } from '../hooks/progress';
import { isEmptyResult } from '../hooks/coverage';
import StudentProgress from '../components/StudentProgress';
import { Skeleton } from '../components/Skeleton';
import './Home.css';
import './StudentPage.css';

const ONLINE_MS = 2.5 * 60 * 1000;

/** Last time on the site and the exam date; each is optional. */
function useExtras(uid) {
    const [extras, setExtras] = useState({ uid: null, seen: null, examDate: null });
    useEffect(() => {
        let cancelled = false;
        const read = (col) => getDoc(doc(db, col, uid)).then((s) => s.data()).catch(() => undefined);
        Promise.all([read('presence'), read('studyPlans')]).then(([presence, plan]) => {
            if (!cancelled) setExtras({ uid, seen: presence?.at?.toMillis?.() ?? null, checked: Date.now(), examDate: plan?.examDate || null });
        });
        return () => { cancelled = true; };
    }, [uid]);
    return extras.uid === uid ? extras : { seen: null, examDate: null };
}

const ago = (ms) => {
    const days = daysAgo(ms);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
};

function Facts({ uid, email }) {
    const { results, progress, loading } = useProgress(uid, email);
    const { target } = useTargetScore(uid, email);
    const { seen, checked, examDate } = useExtras(uid);
    if (loading) return <Skeleton variant="card" height={96} />;

    const last = results.filter((r) => !isEmptyResult(r)).reduce((m, r) => Math.max(m, resultDate(r)?.getTime() ?? 0), 0);
    const month = Object.entries(progress.activity).reduce((n, [day, tests]) => n + (daysAgo(new Date(`${day}T12:00`).getTime()) < 30 ? tests : 0), 0);
    const facts = [
        ['Level now', progress.overall?.toFixed(1) ?? '–'],
        ['Target', target ? target.toFixed(1) : '–'],
        ['Tests in 30 days', month],
        ['Tests in all', progress.totalTests],
        ['Last test', last ? ago(last) : '–'],
        ...(examDate ? [['Exam', new Date(`${examDate}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })]] : []),
        ...(seen ? [['Last online', checked - seen < ONLINE_MS ? 'Now' : ago(seen)]] : []),
    ];
    return (
        <dl className="home-card sp-facts">
            {facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        </dl>
    );
}

/** One student's results as the student sees them, for admins. */
export default function StudentPage() {
    const { isAdmin } = useAuth();
    const { uid, view } = useParams();
    if (!isAdmin) return <Navigate to="/" replace />;
    return <Student key={uid} uid={uid} view={view} />;
}

function Student({ uid, view }) {
    const { student, loading, error } = useStudent(uid);
    const back = <Link className="sp-back" to="/admin/stats"><ArrowLeft size={18} aria-hidden="true" /> Statistics</Link>;

    if (loading) return <div className="home">{back}<Skeleton variant="title" width="40%" /><Skeleton variant="card" height={420} /></div>;
    if (!student) {
        return (
            <div className="home">
                {back}
                <div className="home-card home-error" role="alert">
                    <h3>{error ? 'This student could not be loaded' : 'There is no such student'}</h3>
                    <p>{error ? 'Check the internet connection and reload the page.' : 'The account may have been deleted.'}</p>
                </div>
            </div>
        );
    }
    return (
        <div className="home">
            {back}
            <header className="sp-head">
                {student.photoURL ? <img src={student.photoURL} alt="" /> : <span aria-hidden="true">{student.name[0].toUpperCase()}</span>}
                <div>
                    <h1 className="pg-title">{student.name}</h1>
                    {student.email !== student.name && <p>{student.email}</p>}
                </div>
            </header>
            <Facts uid={uid} email={student.email} />
            <StudentProgress userId={uid} email={student.email} base={`/admin/students/${uid}`} view={view} />
        </div>
    );
}
