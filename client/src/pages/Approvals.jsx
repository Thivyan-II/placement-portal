import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import { useFetch } from '../hooks/useFetch';
import { useQueryParams } from '../hooks/useQueryParams';
import { Spinner, ErrorState, EmptyState, Notice } from '../components/States';
import { PageHeader, Pagination, fmtDay } from '../components/ui';

/** TPO queue of job postings waiting for review. */
export default function Approvals() {
  const { apiParams, update } = useQueryParams({ status: 'PENDING_APPROVAL', sort: '-createdAt', limit: '10' });
  const { data, loading, error, reload } = useFetch('/jobs', apiParams);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);

  async function review(job, decision) {
    let note = '';
    if (decision === 'REJECT') {
      note = prompt(`Reason for rejecting "${job.title}" (optional):`) ?? null;
      if (note === null) return;
    }
    setBusy(job.id);
    setNotice(null);
    try {
      await api.patch(`/jobs/${job.id}/approval`, { decision, note });
      setNotice({ type: 'success', text: `"${job.title}" ${decision === 'APPROVE' ? 'approved' : 'rejected'}` });
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    } finally {
      setBusy(null);
      reload();
    }
  }

  return (
    <div>
      <PageHeader title="Pending approvals" subtitle="Approved postings become visible to eligible students immediately." />
      <Notice notice={notice} onClose={() => setNotice(null)} />
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data.data.length === 0 ? (
        <EmptyState title="All caught up">No postings are waiting for review.</EmptyState>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Job</th><th>Company</th><th>CTC</th><th>Criteria</th><th>Deadline</th><th></th></tr></thead>
            <tbody>
              {data.data.map((j) => (
                <tr key={j.id}>
                  <td><Link className="font-medium text-indigo-700 hover:underline" to={`/jobs/${j.id}`}>{j.title}</Link></td>
                  <td>{j.company.name}</td>
                  <td>{Number(j.ctcLpa).toFixed(2)} LPA</td>
                  <td className="text-xs">CGPA ≥ {j.minCgpa}, ≤ {j.maxBacklogs} backlogs, {j.batch}, {j.branches.join('/')}</td>
                  <td>{fmtDay(j.deadline)}</td>
                  <td className="whitespace-nowrap text-right">
                    <button className="btn mr-1" disabled={busy === j.id} onClick={() => review(j, 'APPROVE')}>Approve</button>
                    <button className="btn-danger" disabled={busy === j.id} onClick={() => review(j, 'REJECT')}>Reject</button>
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
