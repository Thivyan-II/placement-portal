import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import { useFetch } from '../hooks/useFetch';
import { useQueryParams } from '../hooks/useQueryParams';
import { Spinner, ErrorState, EmptyState, Notice } from '../components/States';
import { Field, PageHeader, Pagination, fmtDay } from '../components/ui';

const ROLE_LABEL = { STUDENT: 'Student', RECRUITER: 'Recruiter', TPO_ADMIN: 'TPO Admin' };

export default function Users() {
  const { params, apiParams, update } = useQueryParams({ sort: '-createdAt', limit: '20' });
  const { data, loading, error, reload } = useFetch('/users', apiParams);
  const { data: companies } = useFetch('/companies');
  const [notice, setNotice] = useState(null);
  const [form, setForm] = useState({ fullName: '', email: '', password: '', role: 'RECRUITER', companyId: '', designation: '' });
  const [showForm, setShowForm] = useState(false);

  async function create(e) {
    e.preventDefault();
    setNotice(null);
    try {
      const body = { ...form, companyId: form.role === 'RECRUITER' ? Number(form.companyId) : undefined };
      if (form.role !== 'RECRUITER') delete body.designation;
      await api.post('/users', body);
      setNotice({ type: 'success', text: `Account created for ${form.email}` });
      setForm({ ...form, fullName: '', email: '', password: '' });
      setShowForm(false);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    }
  }

  async function toggle(u) {
    setNotice(null);
    try {
      await api.patch(`/users/${u.id}`, { isActive: !u.isActive });
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    }
  }

  return (
    <div>
      <PageHeader title="Users" subtitle="Students self-register. Recruiter and TPO accounts are created here.">
        <button className="btn" onClick={() => setShowForm((s) => !s)}>{showForm ? 'Close' : '+ New account'}</button>
      </PageHeader>

      {showForm && (
        <form onSubmit={create} className="card mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
          <Field label="Full name"><input className="input" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
          <Field label="Email"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Initial password" hint="8+ chars, letter and digit"><input className="input" type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <Field label="Role">
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="RECRUITER">Recruiter</option>
              <option value="TPO_ADMIN">TPO Admin</option>
            </select>
          </Field>
          {form.role === 'RECRUITER' && (
            <>
              <Field label="Company">
                <select className="input" required value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })}>
                  <option value="">Select…</option>
                  {companies?.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="Designation"><input className="input" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></Field>
            </>
          )}
          <div className="col-span-full"><button className="btn">Create account</button></div>
        </form>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <input className="input w-64" placeholder="Search name or email…" defaultValue={params.q || ''} onKeyDown={(e) => e.key === 'Enter' && update({ q: e.target.value })} onBlur={(e) => e.target.value !== (params.q || '') && update({ q: e.target.value })} />
        <select className="input w-44" value={params.role || ''} onChange={(e) => update({ role: e.target.value })}>
          <option value="">All roles</option>
          <option value="STUDENT">Students</option>
          <option value="RECRUITER">Recruiters</option>
          <option value="TPO_ADMIN">TPO Admins</option>
        </select>
        <select className="input w-44" value={params.isActive || ''} onChange={(e) => update({ isActive: e.target.value })}>
          <option value="">Active & disabled</option>
          <option value="true">Active only</option>
          <option value="false">Disabled only</option>
        </select>
      </div>

      <Notice notice={notice} onClose={() => setNotice(null)} />

      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data.data.length === 0 ? (
        <EmptyState title="No users match" />
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Company</th><th>Joined</th><th>Status</th></tr></thead>
            <tbody>
              {data.data.map((u) => (
                <tr key={u.id}>
                  <td>{u.fullName}</td>
                  <td>{u.email}</td>
                  <td>{ROLE_LABEL[u.role?.name]}</td>
                  <td>{u.recruiter?.company?.name || '—'}</td>
                  <td>{fmtDay(u.createdAt)}</td>
                  <td>
                    <button className={u.isActive ? 'btn-secondary' : 'btn-danger'} onClick={() => toggle(u)} title="Click to toggle">
                      {u.isActive ? 'Active' : 'Disabled'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination meta={data.meta} onPage={(page) => update({ page }, { resetPage: false })} />}
    </div>
  );
}
