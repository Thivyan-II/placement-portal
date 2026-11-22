import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, errorMessage, errorInfo } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Spinner, ErrorState } from '../components/States';
import { BRANCHES, Field, PageHeader } from '../components/ui';

const EMPTY = { title: '', description: '', location: '', ctcLpa: '', minCgpa: 6, maxBacklogs: 0, batch: 2026, deadline: '', branches: ['CSE'], companyId: '' };

/** Create (POST) or fully replace (PUT) a job posting. */
export default function JobForm() {
  const { id } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [loadState, setLoadState] = useState({ loading: Boolean(id), error: null });
  const [companies, setCompanies] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (can('job:approve')) api.get('/companies').then((r) => setCompanies(r.data.data)).catch(() => {});
    if (!id) return;
    api
      .get(`/jobs/${id}`)
      .then(({ data }) => {
        setForm({ ...EMPTY, ...data, location: data.location || '', deadline: data.deadline.slice(0, 16) });
        setLoadState({ loading: false, error: null });
      })
      .catch((err) => setLoadState({ loading: false, error: errorInfo(err) }));
  }, [id, can]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const toggleBranch = (b) => setForm({ ...form, branches: form.branches.includes(b) ? form.branches.filter((x) => x !== b) : [...form.branches, b] });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const body = {
      title: form.title,
      description: form.description,
      location: form.location || null,
      ctcLpa: Number(form.ctcLpa),
      minCgpa: Number(form.minCgpa),
      maxBacklogs: Number(form.maxBacklogs),
      batch: Number(form.batch),
      deadline: new Date(form.deadline).toISOString(),
      branches: form.branches,
      ...(form.companyId ? { companyId: Number(form.companyId) } : {}),
    };
    try {
      const { data } = id ? await api.put(`/jobs/${id}`, body) : await api.post('/jobs', body);
      navigate(`/jobs/${data.id}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loadState.loading) return <Spinner />;
  if (loadState.error) return <ErrorState error={loadState.error} />;

  return (
    <div className="max-w-3xl">
      <PageHeader title={id ? 'Edit job posting' : 'Post a job'} subtitle="Postings are reviewed by the placement cell before students can see them." />
      <form onSubmit={submit} className="card space-y-4">
        {can('job:approve') && !id && (
          <Field label="Company">
            <select className="input" required value={form.companyId} onChange={set('companyId')}>
              <option value="">Select…</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field label="Title"><input className="input" required value={form.title} onChange={set('title')} /></Field>
          <Field label="Location"><input className="input" value={form.location} onChange={set('location')} /></Field>
        </div>
        <Field label="Description"><textarea className="input min-h-28" required value={form.description} onChange={set('description')} /></Field>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          <Field label="CTC (LPA)"><input className="input" type="number" step="0.01" min="0" required value={form.ctcLpa} onChange={set('ctcLpa')} /></Field>
          <Field label="Min CGPA"><input className="input" type="number" step="0.01" min="0" max="10" required value={form.minCgpa} onChange={set('minCgpa')} /></Field>
          <Field label="Max backlogs"><input className="input" type="number" min="0" required value={form.maxBacklogs} onChange={set('maxBacklogs')} /></Field>
          <Field label="Batch"><input className="input" type="number" required value={form.batch} onChange={set('batch')} /></Field>
          <Field label="Deadline"><input className="input" type="datetime-local" required value={form.deadline} onChange={set('deadline')} /></Field>
        </div>
        <Field label="Eligible branches">
          <div className="flex flex-wrap gap-3">
            {BRANCHES.map((b) => (
              <label key={b} className="flex items-center gap-1 text-sm">
                <input type="checkbox" checked={form.branches.includes(b)} onChange={() => toggleBranch(b)} /> {b}
              </label>
            ))}
          </div>
        </Field>
        {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700" role="alert">{error}</p>}
        <div className="flex gap-2">
          <button className="btn" disabled={busy}>{busy ? 'Saving…' : id ? 'Save & resubmit' : 'Submit for approval'}</button>
          <button type="button" className="btn-secondary" onClick={() => navigate(-1)}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
