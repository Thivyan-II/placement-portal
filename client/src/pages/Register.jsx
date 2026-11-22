import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { errorMessage } from '../api/client';
import { BRANCHES, Field } from '../components/ui';

export default function Register() {
  const { register, status } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', password: '', rollNo: '', branch: 'CSE', batch: 2026, cgpa: '', backlogs: 0, phone: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  if (status === 'authenticated') return <Navigate to="/" replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await register({ ...form, batch: Number(form.batch), cgpa: Number(form.cgpa), backlogs: Number(form.backlogs), phone: form.phone || null });
      navigate('/profile');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-lg space-y-4">
        <h1 className="text-xl font-semibold">Student registration</h1>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Full name"><input className="input" required value={form.fullName} onChange={set('fullName')} /></Field>
          <Field label="Roll number"><input className="input" required value={form.rollNo} onChange={set('rollNo')} /></Field>
          <Field label="Email"><input className="input" type="email" required value={form.email} onChange={set('email')} /></Field>
          <Field label="Password" hint="8+ characters, a letter and a digit"><input className="input" type="password" required minLength={8} value={form.password} onChange={set('password')} /></Field>
          <Field label="Branch">
            <select className="input" value={form.branch} onChange={set('branch')}>
              {BRANCHES.map((b) => <option key={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Batch (graduation year)"><input className="input" type="number" required value={form.batch} onChange={set('batch')} /></Field>
          <Field label="CGPA"><input className="input" type="number" step="0.01" min="0" max="10" required value={form.cgpa} onChange={set('cgpa')} /></Field>
          <Field label="Active backlogs"><input className="input" type="number" min="0" value={form.backlogs} onChange={set('backlogs')} /></Field>
          <Field label="Phone"><input className="input" value={form.phone} onChange={set('phone')} /></Field>
        </div>
        {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700" role="alert">{error}</p>}
        <button className="btn w-full" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        <p className="text-center text-sm text-slate-600">
          Already registered? <Link to="/login" className="text-indigo-600 hover:underline">Sign in</Link>
        </p>
      </form>
    </div>
  );
}
