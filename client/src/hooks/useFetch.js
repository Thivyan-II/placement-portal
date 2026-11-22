import { useCallback, useEffect, useState } from 'react';
import { api, errorInfo } from '../api/client';

/**
 * Minimal data-fetching hook (deliberately hand-written instead of TanStack
 * Query, to make loading / error / cancellation handling explicit).
 * Re-fetches whenever `url` or the serialised `params` change.
 */
export function useFetch(url, params) {
  const [state, setState] = useState({ data: null, loading: Boolean(url), error: null });
  const [nonce, setNonce] = useState(0);
  const key = JSON.stringify(params || {});

  useEffect(() => {
    if (!url) return undefined;
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    api
      .get(url, { params: JSON.parse(key), signal: controller.signal })
      .then((res) => setState({ data: res.data, loading: false, error: null }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState((s) => ({ ...s, loading: false, error: errorInfo(err) }));
      });
    return () => controller.abort();
  }, [url, key, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload };
}
