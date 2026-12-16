import { useState, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { doc, updateDoc, collection, query, where, limit, getDocs } from 'firebase/firestore';
import { updatePassword, EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage } from '../firebase';
import { Camera } from 'lucide-react';
import './Settings.css';

export default function Settings() {
    const { user, userData } = useAuth();

    return (
        <div className="settings-page page-enter">
            {/* Profile Card */}
            <div className="profile-card glass-card">
                <div className="profile-avatar">
                    {userData?.photoURL ? (
                        <img src={userData.photoURL} alt="Profile" />
                    ) : (
                        <span>{(userData?.name || 'U')[0].toUpperCase()}</span>
                    )}
                </div>
                <div className="profile-info">
                    <h2>{userData?.name || 'User'}</h2>
                    <p>{userData?.email || user?.email}</p>
                    <span className={`role-badge ${userData?.role === 'admin' ? 'admin' : 'student'}`}>
                        {(userData?.role || 'student').charAt(0).toUpperCase() + (userData?.role || 'student').slice(1)}
                    </span>
                </div>
            </div>

            <PersonalTab />
        </div>
    );
}

/* ─── Photo, name, username, password ─── */
function PersonalTab() {
    const { user, userData } = useAuth();
    const [name, setName] = useState(userData?.name || '');
    const [username, setUsername] = useState(userData?.username || '');
    const [currentPw, setCurrentPw] = useState('');
    const [newPw, setNewPw] = useState('');
    const [confirmPw, setConfirmPw] = useState('');
    const [msg, setMsg] = useState(null);
    const [saving, setSaving] = useState('');
    const fileRef = useRef();

    const showMsg = (text, type = 'success') => {
        setMsg({ text, type });
        setTimeout(() => setMsg(null), 4000);
    };

    const saveName = async () => {
        if (!name.trim()) return showMsg('Please enter a valid name', 'error');
        setSaving('name');
        try {
            await updateDoc(doc(db, 'users', user.uid), { name: name.trim() });
            showMsg('Name updated!');
        } catch (e) { showMsg('Failed: ' + e.message, 'error'); }
        setSaving('');
    };

    const saveUsername = async () => {
        if (!username.trim()) return showMsg('Please enter a username', 'error');
        setSaving('username');
        try {
            const q = query(collection(db, 'users'), where('username', '==', username.trim()), limit(1));
            const snap = await getDocs(q);
            if (!snap.empty && snap.docs[0].id !== user.uid) {
                showMsg('Username already taken', 'error');
                setSaving('');
                return;
            }
            await updateDoc(doc(db, 'users', user.uid), { username: username.trim() });
            showMsg('Username updated!');
        } catch (e) { showMsg('Failed: ' + e.message, 'error'); }
        setSaving('');
    };

    const changePw = async () => {
        if (!currentPw || !newPw || !confirmPw) return showMsg('Fill all password fields', 'error');
        if (newPw.length < 6) return showMsg('Password must be at least 6 characters', 'error');
        if (newPw !== confirmPw) return showMsg('Passwords do not match', 'error');
        setSaving('password');
        try {
            const cred = EmailAuthProvider.credential(user.email, currentPw);
            await reauthenticateWithCredential(user, cred);
            await updatePassword(user, newPw);
            setCurrentPw(''); setNewPw(''); setConfirmPw('');
            showMsg('Password changed!');
        } catch (e) {
            const msgs = { 'auth/wrong-password': 'Current password incorrect', 'auth/weak-password': 'Password too weak' };
            showMsg(msgs[e.code] || 'Failed: ' + e.message, 'error');
        }
        setSaving('');
    };

    const uploadPfp = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setSaving('pfp');
        try {
            const sRef = storageRef(storage, `profilePictures/${user.uid}`);
            await uploadBytes(sRef, file);
            const url = await getDownloadURL(sRef);
            await updateDoc(doc(db, 'users', user.uid), { photoURL: url });
            showMsg('Profile picture updated!');
        } catch (e) { showMsg('Upload failed: ' + e.message, 'error'); }
        setSaving('');
    };

    return (
        <div className="personal-tab">
            {msg && <div className={`flash-msg ${msg.type}`}>{msg.text}</div>}

            {/* Profile Picture */}
            <div className="personal-section glass-card">
                <h4>Profile Picture</h4>
                <div className="pfp-section">
                    <div className="pfp-preview">
                        {userData?.photoURL ? <img src={userData.photoURL} alt="Profile" /> : <span>{(userData?.name || 'U')[0]}</span>}
                    </div>
                    <button className="upload-btn" onClick={() => fileRef.current?.click()} disabled={saving === 'pfp'}>
                        <Camera size={16} /> {saving === 'pfp' ? 'Uploading...' : 'Change Photo'}
                    </button>
                    <input ref={fileRef} type="file" accept="image/*" hidden onChange={uploadPfp} />
                </div>
            </div>

            {/* Name */}
            <div className="personal-section glass-card">
                <h4>Full Name</h4>
                <div className="input-row">
                    <input value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" />
                    <button onClick={saveName} disabled={saving === 'name'}>{saving === 'name' ? 'Saving...' : 'Save'}</button>
                </div>
            </div>

            {/* Username */}
            <div className="personal-section glass-card">
                <h4>Username</h4>
                <div className="input-row">
                    <input value={username} onChange={e => setUsername(e.target.value)} placeholder="Choose a username" />
                    <button onClick={saveUsername} disabled={saving === 'username'}>{saving === 'username' ? 'Saving...' : 'Save'}</button>
                </div>
            </div>

            {/* Password */}
            <div className="personal-section glass-card">
                <h4>Change Password</h4>
                <div className="pw-fields">
                    <input type="password" value={currentPw} onChange={e => setCurrentPw(e.target.value)} placeholder="Current password" />
                    <input type="password" value={newPw} onChange={e => setNewPw(e.target.value)} placeholder="New password" />
                    <input type="password" value={confirmPw} onChange={e => setConfirmPw(e.target.value)} placeholder="Confirm new password" />
                </div>
                <button className="pw-btn" onClick={changePw} disabled={saving === 'password'}>
                    {saving === 'password' ? 'Changing...' : 'Change Password'}
                </button>
            </div>
        </div>
    );
}
