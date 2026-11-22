import { Link } from 'react-router-dom';
import { useFetch } from '../hooks/useFetch';
import { Spinner, ErrorState } from '../components/States';
import { PageHeader } from '../components/ui';

/** TPO landing page: plain numbers, no chart library. */
export default function Overview() {
  const { data, loading, error, reload } = useFetch('/stats');

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const apps = data.applicationsByStatus;
  const jobs = data.jobsByStatus;
  const tile = (label, value, to) => (
    <div className="card">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {to && <Link to={to} className="text-xs text-indigo-600 hover:underline">View →</Link>}
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Placement overview" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {tile('Students', data.students.toLocaleString(), '/students')}
        {tile('Students with an offer', data.studentsPlaced.toLocaleString())}
        {tile('Placement rate', `${data.placementRate}%`)}
        {tile('Jobs awaiting approval', jobs.PENDING_APPROVAL || 0, '/approvals')}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h2 className="mb-3 font-semibold">Applications by stage</h2>
          <table className="table">
            <tbody>
              {['APPLIED', 'SHORTLISTED', 'INTERVIEWED', 'OFFERED', 'REJECTED'].map((s) => (
                <tr key={s}><td>{s}</td><td className="text-right font-mono">{(apps[s] || 0).toLocaleString()}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h2 className="mb-3 font-semibold">Top companies by offers</h2>
          <table className="table">
            <tbody>
              {data.topCompaniesByOffers.length === 0 ? (
                <tr><td className="text-slate-500">No offers yet</td></tr>
              ) : (
                data.topCompaniesByOffers.map((c) => (
                  <tr key={c.name}><td>{c.name}</td><td className="text-right font-mono">{c.offers}</td></tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
