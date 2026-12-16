import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import { useAuth } from '../context/AuthContext';
import { usePresenceBeat } from '../hooks/usePresence';

export default function DashboardLayout() {
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const { user } = useAuth();
    usePresenceBeat(user?.uid);

    return (
        <div className="dashboard-layout">
            <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
            <div className="dashboard-main">
                <TopBar onMenuToggle={() => setSidebarOpen(prev => !prev)} />
                <main className="dashboard-content page-enter">
                    <Outlet />
                </main>
            </div>
        </div>
    );
}
