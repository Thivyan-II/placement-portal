import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, errorMessage, openResume } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useFetch } from '../hooks/useFetch';
import { Spinner, ErrorState, EmptyState, Notice } from '../components/States';
import { Badge, Field, Pagination, fmtDate, fmtDay } from '../components/ui';

// Mirrors the server's state machine to decide which buttons to SHOW.
// The server re-checks every transition and answers 409 if it is invalid.
const NEXT = { APPLIED: ['SHORTLISTED', 'REJECTED'], SHORTLISTED: ['INTERVIEWED', 'REJECTED'], INTERVIEWED: ['OFFERED', 'REJECTED'], OFFERED: [], REJECTED: [] };

export default function JobDetail() {
  const { id } = useParams();
  const { can, canAny } = useAuth();
  const { data: job, loading, error, reload } = useFetch(`/jobs/${id}`);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  async function act(fn, success) {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      setNotice({ type: 'success', text: success });
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  if (loading && !job) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const isStudent = can('application:create');
  const manages = can('job:update_own');

  return (
    <div className="space-y-6">
      <Link to="/jobs" className="text-sm text-indigo-600 hover:underline">
        ← All jobs
      </Link>
      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">{job.title}</h1>
            <p className="text-slate-600">
              {job.company?.name} · {job.location || 'Location TBD'} · <strong>{Number(job.ctcLpa).toFixed(2)} LPA</strong>
            </p>
          </div>
          <Badge value={job.status} />
        </div>
        <p className="mt-4 whitespace-pre-line text-sm text-slate-700">{job.description}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
          <div><dt className="text-slate-500">Min CGPA</dt><dd>{job.minCgpa}</dd></div>
          <div><dt className="text-slate-500">Max backlogs</dt><dd>{job.maxBacklogs}</dd></div>
          <div><dt className="text-slate-500">Batch</dt><dd>{job.batch}</dd></div>
          <div><dt className="text-slate-500">Branches</dt><dd>{job.branches.join(', ')}</dd></div>
          <div><dt className="text-slate-500">Deadline</dt><dd>{fmtDay(job.deadline)}</dd></div>
        </dl>

        <Notice notice={notice} onClose={() => setNotice(null)} />

        <div className="mt-4 flex flex-wrap gap-2">
          {/* TPO only. A student never sees these buttons - and the API returns 403 if they call the endpoint anyway. */}
          {can('job:approve') && job.status === 'PENDING_APPROVAL' && (
            <>
              <button className="btn" disabled={busy} onClick={() => act(() => api.patch(`/jobs/${id}/approval`, { decision: 'APPROVE' }), 'Job approved and opened to students')}>
                Approve
              </button>
              <button className="btn-danger" disabled={busy} onClick={() => act(() => api.patch(`/jobs/${id}/approval`, { decision: 'REJECT' }), 'Job rejected')}>
                Reject
              </button>
            </>
          )}
          {manages && ['PENDING_APPROVAL', 'REJECTED'].includes(job.status) && (
            <Link className="btn-secondary" to={`/jobs/${id}/edit`}>Edit posting</Link>
          )}
          {manages && job.status === 'OPEN' && (
            <button className="btn-secondary" disabled={busy} onClick={() => confirm('Close this job to new applications?') && act(() => api.patch(`/jobs/${id}/close`), 'Job closed')}>
              Close applications
            </button>
          )}
        </div>
      </div>

      {isStudent && <StudentPanel job={job} busy={busy} act={act} />}
      {can('slot:manage') && ['OPEN', 'CLOSED'].includes(job.status) && <SlotManager jobId={job.id} />}
      {canAny('application:read_job', 'application:read_all') && <Applicants jobId={job.id} />}
    </div>
  );
}

function StudentPanel({ job, busy, act }) {
  const app = job.myApplication;
  if (!app) {
    const eligible = job.eligibility?.length === 0;
    return (
      <div className="card">
        <h2 className="mb-2 font-semibold">Apply</h2>
        {eligible ? (
          <p className="text-sm text-green-700">You meet all eligibility criteria.</p>
        ) : (
          <ul className="list-inside list-disc text-sm text-red-700">
            {job.eligibility?.map((p) => <li key={p}>{p}</li>)}
          </ul>
        )}
        <button className="btn mt-3" disabled={busy || !eligible || job.status !== 'OPEN'} onClick={() => act(() => api.post(`/jobs/${job.id}/applications`), 'Application submitted')}>
          Apply now
        </button>
        <p className="mt-2 text-xs text-slate-500">A resume must be uploaded on your profile before applying.</p>
      </div>
    );
  }
  return (
    <div className="card">
      <h2 className="mb-2 font-semibold">
        Your application <Badge value={app.status} />
      </h2>
      {app.status === 'SHORTLISTED' ? <StudentSlots jobId={job.id} /> : <p className="text-sm text-slate-600">Interview slots open once you are shortlisted.</p>}
    </div>
  );
}

/** Students pick an interview slot. Two students racing for one slot: one gets 201, the other a clean 409. */
function StudentSlots({ jobId }) {
  const { data, loading, error, reload } = useFetch(`/jobs/${jobId}/slots`);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);

  async function book(slotId) {
    setBusyId(slotId);
    setNotice(null);
    try {
      await api.post(`/slots/${slotId}/booking`);
      setNotice({ type: 'success', text: 'Interview slot booked!' });
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    } finally {
      setBusyId(null);
      reload(); // either way, show the latest availability
    }
  }

  async function cancel(bookingId) {
    setBusyId(bookingId);
    try {
      await api.delete(`/bookings/${bookingId}`);
      setNotice({ type: 'success', text: 'Booking cancelled' });
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    } finally {
      setBusyId(null);
      reload();
    }
  }

  if (loading && !data) return <Spinner label="Loading slots" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const hasBooking = data.data.some((s) => s.bookedByMe);

  return (
    <div>
      <Notice notice={notice} onClose={() => setNotice(null)} />
      {data.data.length === 0 ? (
        <EmptyState title="No interview slots published yet">Check back soon.</EmptyState>
      ) : (
        <table className="table">
          <thead><tr><th>When</th><th>Mode</th><th>Location</th><th></th></tr></thead>
          <tbody>
            {data.data.map((s) => (
              <tr key={s.id}>
                <td>{fmtDate(s.startTime)} – {new Date(s.endTime).toLocaleTimeString([], { timeStyle: 'short' })}</td>
                <td>{s.mode}</td>
                <td className="text-xs">{s.bookedByMe ? s.location : '—'}</td>
                <td className="text-right">
                  {s.bookedByMe ? (
                    <button className="btn-danger" disabled={busyId === s.bookingId} onClick={() => cancel(s.bookingId)}>Cancel booking</button>
                  ) : s.isBooked ? (
                    <span className="text-xs text-slate-500">Taken</span>
                  ) : (
                    <button className="btn" disabled={hasBooking || busyId === s.id} onClick={() => book(s.id)}>
                      {busyId === s.id ? 'Booking…' : 'Book'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function SlotManager({ jobId }) {
  const { data, loading, error, reload } = useFetch(`/jobs/${jobId}/slots`);
  const [form, setForm] = useState({ startTime: '', durationMin: 30, mode: 'ONLINE', location: '' });
  const [notice, setNotice] = useState(null);

  async function create(e) {
    e.preventDefault();
    setNotice(null);
    try {
      const start = new Date(form.startTime);
      await api.post(`/jobs/${jobId}/slots`, {
        startTime: start.toISOString(),
        endTime: new Date(start.getTime() + Number(form.durationMin) * 60000).toISOString(),
        mode: form.mode,
        location: form.location || null,
      });
      setNotice({ type: 'success', text: 'Slot published' });
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    }
  }

  async function remove(slotId) {
    try {
      await api.delete(`/slots/${slotId}`);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    }
  }

  return (
    <div className="card">
      <h2 className="mb-3 font-semibold">Interview slots</h2>
      <form onSubmit={create} className="mb-4 grid grid-cols-2 items-end gap-3 md:grid-cols-5">
        <Field label="Start"><input className="input" type="datetime-local" required value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} /></Field>
        <Field label="Minutes"><input className="input" type="number" min="5" max="240" value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: e.target.value })} /></Field>
        <Field label="Mode">
          <select className="input" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}><option>ONLINE</option><option>ONSITE</option></select>
        </Field>
        <Field label="Room / link"><input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
        <button className="btn">Publish slot</button>
      </form>
      <Notice notice={notice} onClose={() => setNotice(null)} />
      {loading && !data ? (
        <Spinner label="Loading slots" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data.data.length === 0 ? (
        <EmptyState title="No slots yet">Publish slots so shortlisted candidates can book.</EmptyState>
      ) : (
        <table className="table">
          <thead><tr><th>When</th><th>Mode</th><th>Location</th><th>Booked by</th><th></th></tr></thead>
          <tbody>
            {data.data.map((s) => (
              <tr key={s.id}>
                <td>{fmtDate(s.startTime)}</td>
                <td>{s.mode}</td>
                <td className="text-xs">{s.location || '—'}</td>
                <td>{s.booking ? `${s.booking.application.student.user.fullName} (${s.booking.application.student.rollNo})` : <span className="text-slate-400">Free</span>}</td>
                <td className="text-right">{!s.booking && <button className="btn-secondary" onClick={() => remove(s.id)}>Delete</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Applicants({ jobId }) {
  const { can } = useAuth();
  const [q, setQ] = useState({ page: 1, limit: 10, sort: '-createdAt', status: '' });
  const { data, loading, error, reload } = useFetch(`/jobs/${jobId}/applications`, { ...q, status: q.status || undefined });
  const [notice, setNotice] = useState(null);

  async function move(appId, status) {
    setNotice(null);
    try {
      await api.patch(`/applications/${appId}/status`, { status });
      setNotice({ type: 'success', text: `Application moved to ${status}` });
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    }
    reload();
  }

  const sortBy = (key) => setQ({ ...q, page: 1, sort: q.sort === `-${key}` ? key : `-${key}` });
  const arrow = (key) => (q.sort === key ? ' ↑' : q.sort === `-${key}` ? ' ↓' : '');

  return (
    <div className="card">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Applicants {data && <span className="text-slate-500">({data.meta.total})</span>}</h2>
        <select className="input w-48" value={q.status} onChange={(e) => setQ({ ...q, page: 1, status: e.target.value })}>
          <option value="">All statuses</option>
          {Object.keys(NEXT).map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <Notice notice={notice} onClose={() => setNotice(null)} />
      {loading && !data ? (
        <Spinner label="Loading applicants" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data.data.length === 0 ? (
        <EmptyState title="No applicants in this view" />
      ) : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Branch / batch</th>
                <th><span className="sort-btn" onClick={() => sortBy('cgpa')}>CGPA{arrow('cgpa')}</span></th>
                <th><span className="sort-btn" onClick={() => sortBy('createdAt')}>Applied{arrow('createdAt')}</span></th>
                <th>Status</th>
                <th>Interview</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((a) => (
                <tr key={a.id}>
                  <td>
                    {a.student.user.fullName}
                    <div className="text-xs text-slate-500">{a.student.rollNo} · {a.student.user.email}</div>
                    {a.student.hasResume && (
                      <button className="text-xs text-indigo-600 hover:underline" onClick={() => openResume(a.student.id).catch((e) => setNotice({ type: 'error', text: errorMessage(e) }))}>
                        View resume
                      </button>
                    )}
                  </td>
                  <td>{a.student.branch} · {a.student.batch}</td>
                  <td>{a.student.cgpa}</td>
                  <td>{fmtDay(a.createdAt)}</td>
                  <td><Badge value={a.status} /></td>
                  <td className="text-xs">{a.booking ? fmtDate(a.booking.slot.startTime) : '—'}</td>
                  <td>
                    {can('application:transition') && (
                      <div className="flex flex-wrap gap-1">
                        {NEXT[a.status].map((s) => (
                          <button key={s} className={s === 'REJECTED' ? 'btn-danger' : 'btn-secondary'} onClick={() => move(a.id, s)}>
                            {s === 'REJECTED' ? 'Reject' : `→ ${s.toLowerCase()}`}
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination meta={data.meta} onPage={(page) => setQ({ ...q, page })} />}
    </div>
  );
}
