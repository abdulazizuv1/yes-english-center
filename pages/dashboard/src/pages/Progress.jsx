import { useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import StudentProgress from '../components/StudentProgress';

export default function Progress() {
    const { user } = useAuth();
    const { view } = useParams();
    return (
        <div className="home">
            <h1 className="pg-title">My Progress</h1>
            <StudentProgress userId={user?.uid} email={user?.email} base="/progress" view={view} />
        </div>
    );
}
