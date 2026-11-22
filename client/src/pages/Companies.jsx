import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import { useFetch } from '../hooks/useFetch';
import { Spinner, ErrorState, EmptyState, Notice } from '../components/States';
import { Field, PageHeader } from '../components/ui';

export default function Companies() {
  const { data, loading, error, reload } = useFetch('/companies');
  const [form, setForm] = useState({ name: '', industry: '', website: '' });
  const [notice, setNotice] = useState(null);

  async function create(e) {
    e.preventDefault();
    setNotice(null);
    try {
      await api.post('/companies', { name: form.name, industry: form.industry || null, website: form.website || null });
      setNotice({ type: 'success', text: `${form.name} added` });
      setForm({ name: '', industry: '', website: '' });
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    }
  }

  return (
    <div className="max-w-4xl">
      <PageHeader title="Companies" subtitle="Recruiting organisations. Recruiter accounts are linked to one of these." />
      <form onSubmit={create} className="card mb-4 grid grid-cols-1 items-end gap-3 md:grid-cols-4">
        <Field label="Name"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Industry"><input className="input" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} /></Field>
        <Field label="Website"><input className="input" type="url" placeholder="https://" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} /></Field>
        <button className="btn">Add company</button>
      </form>
      <Notice notice={notice} onClose={() => setNotice(null)} />
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data.data.length === 0 ? (
        <EmptyState title="No companies yet" />
      ) : (
        <div className="card p-0">
          <table className="table">
            <thead><tr><th>Name</th><th>Industry</th><th>Website</th></tr></thead>
            <tbody>
              {data.data.map((c) => (
                <tr key={c.id}>
                  <td className="font-medium">{c.name}</td>
                  <td>{c.industry || '—'}</td>
                  <td>{c.website ? <a className="text-indigo-600 hover:underline" href={c.website} target="_blank" rel="noreferrer">{c.website}</a> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
