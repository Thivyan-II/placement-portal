/** Small, plain building blocks. Deliberately not a component library. */

export function Pagination({ meta, onPage }) {
  if (!meta) return null;
  const { page, totalPages, total, limit, hasNext, hasPrev } = meta;
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
      <span>
        Showing {from}–{to} of {total.toLocaleString()}
      </span>
      <div className="flex items-center gap-2">
        <button className="btn-secondary" disabled={!hasPrev} onClick={() => onPage(page - 1)}>
          ← Prev
        </button>
        <span>
          Page {page} of {totalPages.toLocaleString()}
        </span>
        <button className="btn-secondary" disabled={!hasNext} onClick={() => onPage(page + 1)}>
          Next →
        </button>
      </div>
    </div>
  );
}

const STATUS_COLORS = {
  APPLIED: 'bg-slate-100 text-slate-700',
  SHORTLISTED: 'bg-amber-100 text-amber-800',
  INTERVIEWED: 'bg-blue-100 text-blue-800',
  OFFERED: 'bg-green-100 text-green-800',
  REJECTED: 'bg-red-100 text-red-700',
  OPEN: 'bg-green-100 text-green-800',
  CLOSED: 'bg-slate-200 text-slate-700',
  PENDING_APPROVAL: 'bg-amber-100 text-amber-800',
};

export function Badge({ value }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[value] || 'bg-slate-100 text-slate-700'}`}>
      {String(value).replace('_', ' ')}
    </span>
  );
}

export function Field({ label, children, hint }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
      </div>
      {children && <div className="flex gap-2">{children}</div>}
    </div>
  );
}

export const BRANCHES = ['CSE', 'IT', 'ECE', 'EEE', 'ME', 'CE', 'MCA', 'AIML'];

export const fmtDate = (d) => (d ? new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const fmtDay = (d) => (d ? new Date(d).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—');
