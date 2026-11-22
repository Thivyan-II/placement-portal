import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useFetch } from '../hooks/useFetch';
import { useQueryParams } from '../hooks/useQueryParams';
import { Spinner, ErrorState, EmptyState } from '../components/States';
import { Badge, BRANCHES, PageHeader, Pagination, fmtDay } from '../components/ui';

/** One list view for all three roles; the API scopes what each role sees. */
export default function Jobs() {
  const { can } = useAuth();
  const isStudent = can('application:create');
  const { params, apiParams, update } = useQueryParams({ sort: 'deadline', limit: '10' });
  const { data, loading, error, reload } = useFetch('/jobs', apiParams);

  return (
    <div>
      <PageHeader
        title={isStudent ? 'Open positions' : can('job:approve') ? 'All job postings' : 'Your company’s job postings'}
        subtitle={isStudent ? 'Jobs approved by the placement cell' : undefined}
      >
        {can('job:create') && (
          <Link to="/jobs/new" className="btn">
            + Post a job
          </Link>
        )}
      </PageHeader>

      <div className="card mb-4 grid grid-cols-2 gap-3 md:grid-cols-6">
        <input className="input md:col-span-2" placeholder="Search title…" defaultValue={params.q || ''} onKeyDown={(e) => e.key === 'Enter' && update({ q: e.target.value })} onBlur={(e) => e.target.value !== (params.q || '') && update({ q: e.target.value })} />
        {!isStudent && (
          <select className="input" value={params.status || ''} onChange={(e) => update({ status: e.target.value })}>
            <option value="">Any status</option>
            <option value="PENDING_APPROVAL">Pending approval</option>
            <option value="OPEN">Open</option>
            <option value="CLOSED">Closed</option>
            <option value="REJECTED">Rejected</option>
          </select>
        )}
        <select className="input" value={params.branch || ''} onChange={(e) => update({ branch: e.target.value })} disabled={params.eligibleOnly === 'true'}>
          <option value="">Any branch</option>
          {BRANCHES.map((b) => <option key={b}>{b}</option>)}
        </select>
        <input className="input" type="number" min="0" placeholder="Min CTC (LPA)" defaultValue={params.minCtc || ''} onBlur={(e) => update({ minCtc: e.target.value })} />
        <select className="input" value={params.sort} onChange={(e) => update({ sort: e.target.value })}>
          <option value="deadline">Deadline (soonest)</option>
          <option value="-deadline">Deadline (latest)</option>
          <option value="-ctcLpa">CTC (highest)</option>
          <option value="ctcLpa">CTC (lowest)</option>
          <option value="-createdAt">Newest</option>
        </select>
        {isStudent && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={params.eligibleOnly === 'true'} onChange={(e) => update({ eligibleOnly: e.target.checked ? 'true' : '' })} />
            Only jobs I’m eligible for
          </label>
        )}
      </div>

      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data.data.length === 0 ? (
        <EmptyState title="No jobs match these filters">Try clearing a filter.</EmptyState>
      ) : (
        <div className={`card overflow-x-auto p-0 ${loading ? 'opacity-60' : ''}`}>
          <table className="table">
            <thead>
              <tr>
                <th>Role</th>
                <th>Company</th>
                <th>CTC (LPA)</th>
                <th>Eligibility</th>
                <th>Deadline</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((j) => (
                <tr key={j.id}>
                  <td>
                    <Link to={`/jobs/${j.id}`} className="font-medium text-indigo-700 hover:underline">
                      {j.title}
                    </Link>
                    <div className="text-xs text-slate-500">{j.location}</div>
                  </td>
                  <td>{j.company?.name}</td>
                  <td>{Number(j.ctcLpa).toFixed(2)}</td>
                  <td className="text-xs text-slate-600">
                    CGPA ≥ {j.minCgpa} · ≤ {j.maxBacklogs} backlogs · {j.batch}
                    <div>{j.branches.join(', ')}</div>
                  </td>
                  <td>{fmtDay(j.deadline)}</td>
                  <td>{isStudent ? j.myApplication ? <Badge value={j.myApplication.status} /> : <span className="text-xs text-slate-500">Not applied</span> : <Badge value={j.status} />}</td>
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
