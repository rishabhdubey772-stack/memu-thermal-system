import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { apiError } from '../api';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const user = await login(email, password);
      navigate(`/${user.role.toLowerCase()}`);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{
        backgroundImage: 'linear-gradient(rgba(10,22,40,0.72), rgba(10,22,40,0.82)), url(/images/train-bg.svg)',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundAttachment: 'fixed',
      }}
    >
      <div className="w-full max-w-md">
        <div className="text-center text-white mb-8">
          <div className="text-2xl font-bold leading-tight">Train Set Depot C.B. Ganj</div>
          <div className="text-brand-200 mt-1 text-lg">MEMU/DEMU Thermal Scanning</div>
        </div>
        <form onSubmit={submit} className="card p-6 md:p-8">
          <h1 className="text-xl font-bold text-ink-900 mb-1">Sign in</h1>
          <p className="text-sm text-slate-500 mb-6">Enter your credentials to continue.</p>
          {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
          <label className="label">Email</label>
          <input className="input mb-4" type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@memu.local" autoComplete="username" />
          <label className="label">Password</label>
          <div className="relative mb-6">
            <input className="input pr-16" type={showPw ? 'text' : 'password'} required value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-brand-600 px-2 py-1" onClick={() => setShowPw(s => !s)}>
              {showPw ? 'Hide' : 'Show'}
            </button>
          </div>
          <button className="btn-primary w-full !py-3" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p className="text-center text-brand-200 text-xs mt-6">Industrial Thermal Inspection Platform</p>
      </div>
    </div>
  );
}
