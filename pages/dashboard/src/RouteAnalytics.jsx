import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/* The dashboard's routes live after "#/", which Google Analytics cannot tell
   apart (it would count every screen as one page), so index.html loads
   /analytics.js with data-spa and this reports each route as its own page:
   /pages/dashboard/reading, /pages/dashboard/admin/results, … Set ids are
   folded into one name so the reports stay readable. It also names the
   browser tab after the screen. */

const TYPES = { listening: 'Listening', reading: 'Reading', writing: 'Writing', fullmock: 'Full mock' };

function describe(pathname) {
    const parts = pathname.split('/').filter(Boolean);
    const [a, b, c] = parts;
    if (!a) return { path: '', title: 'Dashboard' };
    if (a === 'progress') {
        if (b === 'questions') return { path: 'progress/questions', title: 'My progress · Question types' };
        if (b === 'results') return { path: 'progress/results', title: 'My progress · All results' };
        return { path: 'progress', title: 'My progress' };
    }
    if (a === 'plan') return { path: 'plan', title: 'Daily plan' };
    if (a === 'settings') return { path: 'settings', title: 'Settings' };
    if (a === 'feedback') return { path: 'feedback', title: 'Feedback' };
    if (a === 'admin') {
        if (!b) return { path: 'admin', title: 'Admin' };
        if (b === 'stats') return { path: 'admin/stats', title: 'Admin · Statistics' };
        // never the student's id: one name for every student's page
        if (b === 'students') return { path: 'admin/students/student', title: 'Admin · Student' };
        if (b === 'users') return { path: 'admin/users', title: 'Admin · Users' };
        if (b === 'results') return { path: 'admin/results', title: 'Admin · Test results' };
        if (b === 'tests') return { path: `admin/tests/${c || ''}`, title: `Admin · ${TYPES[c] || 'Tests'} tests` };
    }
    if (a === 'flashcards') {
        if (!b) return { path: 'flashcards', title: 'Flashcards' };
        if (b === 'new') return { path: 'flashcards/new', title: 'Flashcards · New set' };
        if (c === 'edit') return { path: 'flashcards/set/edit', title: 'Flashcards · Edit set' };
        return { path: 'flashcards/set', title: 'Flashcards · Set' };
    }
    if (TYPES[a] && !b) return { path: a, title: TYPES[a] };
    return { path: parts.join('/'), title: 'Dashboard' };
}

export default function RouteAnalytics() {
    const { pathname } = useLocation();
    useEffect(() => {
        const { path, title } = describe(pathname);
        document.title = `${title} · YES English Center`;
        window.yesPageView?.(`/pages/dashboard/${path}`, title);
    }, [pathname]);
    return null;
}
