import { Link } from 'react-router-dom';
import { useFetch } from '../hooks/useFetch';
import { useQueryParams } from '../hooks/useQueryParams';
import { Spinner, ErrorState, EmptyState } from '../components/States';
import { Badge, PageHeader, Pagination, fmtDate, fmtDay } from '../components/ui';

export default function MyApplications() {
  const { params, apiParams, update } = useQueryParams({ sort: '-createdAt', limit: '10' });
  const { data, loading, error, reload } = useFetch('/applications/me', apiParams);

  return (
    <div>
      <PageHeader title="My applications" subtitle="Shortlisted? Open the job to book an interview slot." />
      <div className="mb-4 flex gap-3">
        <select className="input w-48" value={params.status || ''} onChange={(e) => update({ status: e.target.value })}>
          <option value="">All statuses</option>
          {['APPLIED', 'SHORTLISTED', 'INTERVIEWED', 'OFFERED', 'REJECTED'].map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="input w-48" value={params.sort} onChange={(e) => update({ sort: e.target.value })}>
          <option value="-createdAt">Newest first</option>
          <option value="createdAt">Oldest first</option>
          <option value="-updatedAt">Recently updated</option>
        </select>
      </div>
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data.data.length === 0 ? (
        <EmptyState title="No applications yet">
          <Link to="/jobs" className="text-indigo-600 hover:underline">Browse open jobs</Link>
        </EmptyState>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Job</th><th>Company</th><th>Applied</th><th>Status</th><th>Interview</th></tr></thead>
            <tbody>
              {data.data.map((a) => (
                <tr key={a.id}>
                  <td><Link className="font-medium text-indigo-700 hover:underline" to={`/jobs/${a.job.id}`}>{a.job.title}</Link></td>
                  <td>{a.job.company.name}</td>
                  <td>{fmtDay(a.createdAt)}</td>
                  <td><Badge value={a.status} /></td>
                  <td className="text-sm">
                    {a.booking ? fmtDate(a.booking.slot.startTime) : a.status === 'SHORTLISTED' ? <Link className="text-amber-700 hover:underline" to={`/jobs/${a.job.id}`}>Book a slot →</Link> : '—'}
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
