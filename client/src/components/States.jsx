/** The three states every data-fetching view must handle: loading, error, empty. */

export function Spinner({ label = 'Loading' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-slate-500" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
      <span>{label}…</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="my-4 rounded-md border border-red-200 bg-red-50 p-4 text-red-800" role="alert">
      <p className="font-medium">{error?.message || 'Something went wrong'}</p>
      <p className="mt-1 text-xs text-red-700">
        {error?.status && <>HTTP {error.status} </>}
        {error?.code && <>· {error.code} </>}
        {error?.requestId && <>· request {error.requestId}</>}
      </p>
      {onRetry && (
        <button onClick={onRetry} className="mt-3 rounded bg-red-600 px-3 py-1 text-sm text-white hover:bg-red-700">
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title = 'Nothing here yet', children }) {
  return (
    <div className="my-4 rounded-md border border-dashed border-slate-300 p-8 text-center text-slate-500">
      <p className="font-medium text-slate-700">{title}</p>
      {children && <div className="mt-1 text-sm">{children}</div>}
    </div>
  );
}

/** Inline banner for the result of an action (book, apply, transition...). */
export function Notice({ notice, onClose }) {
  if (!notice) return null;
  const tone = notice.type === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-800';
  return (
    <div className={`my-3 flex items-start justify-between gap-4 rounded-md border p-3 text-sm ${tone}`} role="alert">
      <span>{notice.text}</span>
      {onClose && (
        <button onClick={onClose} className="text-xs opacity-70 hover:opacity-100" aria-label="Dismiss">
          ✕
        </button>
      )}
    </div>
  );
}
