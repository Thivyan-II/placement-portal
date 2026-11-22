import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import { useFetch } from '../hooks/useFetch';
import { useQueryParams } from '../hooks/useQueryParams';
import { Spinner, ErrorState, EmptyState, Notice } from '../components/States';
import { PageHeader, Pagination, fmtDate } from '../components/ui';

export default function Notifications() {
  const { params, apiParams, update } = useQueryParams({ limit: '20' });
  const { data, loading, error, reload } = useFetch('/notifications/me', apiParams);
  const [notice, setNotice] = useState(null);

  async function markAll() {
    try {
      await api.post('/notifications/me/read-all');
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    }
  }

  async function markOne(id) {
    try {
      await api.patch(`/notifications/${id}/read`);
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    }
  }

  return (
    <div className="max-w-3xl">
      <PageHeader title="Notifications">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={params.unreadOnly === 'true'} onChange={(e) => update({ unreadOnly: e.target.checked ? 'true' : '' })} /> Unread only
        </label>
        <button className="btn-secondary" onClick={markAll} disabled={!data?.meta?.unread}>Mark all read</button>
      </PageHeader>
      <Notice notice={notice} onClose={() => setNotice(null)} />
      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data.data.length === 0 ? (
        <EmptyState title="No notifications" />
      ) : (
        <ul className="space-y-2">
          {data.data.map((n) => (
            <li key={n._id} className={`card flex items-start justify-between gap-4 ${n.readAt ? 'opacity-60' : ''}`}>
              <div>
                <p className="font-medium">{n.title}</p>
                <p className="text-sm text-slate-700">{n.message}</p>
                <p className="mt-1 text-xs text-slate-500">{fmtDate(n.createdAt)}</p>
              </div>
              {!n.readAt && <button className="btn-secondary shrink-0" onClick={() => markOne(n._id)}>Mark read</button>}
            </li>
          ))}
        </ul>
      )}
      {data && <Pagination meta={data.meta} onPage={(page) => update({ page }, { resetPage: false })} />}
    </div>
  );
}
