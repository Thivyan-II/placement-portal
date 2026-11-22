import { useState } from 'react';
import { errorMessage, openResume } from '../api/client';
import { useFetch } from '../hooks/useFetch';
import { useQueryParams } from '../hooks/useQueryParams';
import { Spinner, ErrorState, EmptyState, Notice } from '../components/States';
import { BRANCHES, PageHeader, Pagination } from '../components/ui';

/**
 * The main list view: every control maps 1:1 onto an API query parameter
 * (?page, ?limit, ?sort, ?branch, ?batch, ?minCgpa, ?maxBacklogs, ?q), and the
 * state lives in the URL. Backed by the (branch, batch, cgpa) index server-side.
 */
export default function Students() {
  const { params, apiParams, update } = useQueryParams({ sort: '-cgpa', limit: '20' });
  const { data, loading, error, reload } = useFetch('/students', apiParams);
  const [notice, setNotice] = useState(null);

  const sortBy = (key) => update({ sort: params.sort === `-${key}` ? key : `-${key}` });
  const arrow = (key) => (params.sort === key ? ' ↑' : params.sort === `-${key}` ? ' ↓' : '');

  return (
    <div>
      <PageHeader title="Student directory" subtitle="Filter by eligibility criteria. Click a column heading to sort." />
      <div className="card mb-4 grid grid-cols-2 gap-3 md:grid-cols-7">
        <input className="input md:col-span-2" placeholder="Name or roll no…" defaultValue={params.q || ''} onKeyDown={(e) => e.key === 'Enter' && update({ q: e.target.value })} onBlur={(e) => e.target.value !== (params.q || '') && update({ q: e.target.value })} />
        <select className="input" value={params.branch || ''} onChange={(e) => update({ branch: e.target.value })}>
          <option value="">All branches</option>
          {BRANCHES.map((b) => <option key={b}>{b}</option>)}
        </select>
        <select className="input" value={params.batch || ''} onChange={(e) => update({ batch: e.target.value })}>
          <option value="">All batches</option>
          {[2025, 2026, 2027, 2028].map((b) => <option key={b}>{b}</option>)}
        </select>
        <input className="input" type="number" step="0.1" min="0" max="10" placeholder="Min CGPA" defaultValue={params.minCgpa || ''} onBlur={(e) => update({ minCgpa: e.target.value })} />
        <input className="input" type="number" min="0" placeholder="Max backlogs" defaultValue={params.maxBacklogs || ''} onBlur={(e) => update({ maxBacklogs: e.target.value })} />
        <select className="input" value={params.limit} onChange={(e) => update({ limit: e.target.value })}>
          {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}
        </select>
      </div>

      <Notice notice={notice} onClose={() => setNotice(null)} />

      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data.data.length === 0 ? (
        <EmptyState title="No students match these criteria">Relax a filter to see more.</EmptyState>
      ) : (
        <div className={`card overflow-x-auto p-0 ${loading ? 'opacity-60' : ''}`}>
          <table className="table">
            <thead>
              <tr>
                <th><span className="sort-btn" onClick={() => sortBy('rollNo')}>Roll no.{arrow('rollNo')}</span></th>
                <th>Name</th>
                <th>Branch</th>
                <th><span className="sort-btn" onClick={() => sortBy('batch')}>Batch{arrow('batch')}</span></th>
                <th><span className="sort-btn" onClick={() => sortBy('cgpa')}>CGPA{arrow('cgpa')}</span></th>
                <th><span className="sort-btn" onClick={() => sortBy('backlogs')}>Backlogs{arrow('backlogs')}</span></th>
                <th>Resume</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((s) => (
                <tr key={s.id}>
                  <td className="font-mono text-xs">{s.rollNo}</td>
                  <td>{s.user.fullName}<div className="text-xs text-slate-500">{s.user.email}</div></td>
                  <td>{s.branch}</td>
                  <td>{s.batch}</td>
                  <td>{s.cgpa}</td>
                  <td>{s.backlogs}</td>
                  <td>
                    {s.hasResume ? (
                      <button className="text-sm text-indigo-600 hover:underline" onClick={() => openResume(s.id).catch((e) => setNotice({ type: 'error', text: errorMessage(e) }))}>View</button>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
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
