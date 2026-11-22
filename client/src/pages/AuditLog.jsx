import { useFetch } from '../hooks/useFetch';
import { useQueryParams } from '../hooks/useQueryParams';
import { Spinner, ErrorState, EmptyState } from '../components/States';
import { PageHeader, Pagination, fmtDate } from '../components/ui';

const ACTIONS = [
  'APPLICATION_STATUS_CHANGED',
  'APPLICATION_CREATED',
  'SLOT_BOOKED',
  'SLOT_BOOKING_CANCELLED',
  'SLOT_CREATED',
  'JOB_CREATED',
  'JOB_APPROVED',
  'JOB_REJECTED',
  'RESUME_UPLOADED',
  'USER_CREATED',
  'USER_UPDATED',
  'REFRESH_TOKEN_REUSE',
];

/** Append-only audit trail stored in MongoDB. */
export default function AuditLog() {
  const { params, apiParams, update } = useQueryParams({ limit: '25' });
  const { data, loading, error, reload } = useFetch('/audit-logs', apiParams);

  return (
    <div>
      <PageHeader title="Audit log" subtitle="Every state change, who made it, and the request ID that links it to server logs." />
      <div className="mb-4 flex flex-wrap gap-3">
        <select className="input w-72" value={params.action || ''} onChange={(e) => update({ action: e.target.value })}>
          <option value="">All actions</option>
          {ACTIONS.map((a) => <option key={a}>{a}</option>)}
        </select>
        <input className="input w-40" placeholder="Actor user ID" defaultValue={params.actorId || ''} onBlur={(e) => update({ actorId: e.target.value })} />
      </div>
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data.data.length === 0 ? (
        <EmptyState title="No log entries" />
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>When</th><th>Action</th><th>Actor</th><th>Entity</th><th>Changes</th><th>Request ID</th></tr></thead>
            <tbody>
              {data.data.map((l) => (
                <tr key={l._id}>
                  <td className="whitespace-nowrap">{fmtDate(l.createdAt)}</td>
                  <td className="font-mono text-xs">{l.action}</td>
                  <td>{l.actorId ? `#${l.actorId} (${l.actorRole})` : 'system'}</td>
                  <td>{l.entity} #{l.entityId}</td>
                  <td className="max-w-xs truncate font-mono text-xs" title={JSON.stringify(l.changes)}>{l.changes ? JSON.stringify(l.changes) : '—'}</td>
                  <td className="font-mono text-xs text-slate-500">{l.requestId?.slice(0, 8) || '—'}</td>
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
