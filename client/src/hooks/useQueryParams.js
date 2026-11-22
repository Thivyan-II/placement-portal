import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * List-view state lives in the URL (?page=2&sort=-cgpa&branch=CSE), so a
 * filtered, sorted page can be bookmarked or shared, and the same keys are
 * passed straight through to the API as query parameters.
 */
export function useQueryParams(defaults = {}) {
  const [searchParams, setSearchParams] = useSearchParams();

  const params = useMemo(() => {
    const out = { ...defaults };
    for (const [k, v] of searchParams.entries()) out[k] = v;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const update = useCallback(
    (changes, { resetPage = true } = {}) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v === '' || v === undefined || v === null || v === false) next.delete(k);
          else next.set(k, String(v));
        }
        if (resetPage && !('page' in changes)) next.delete('page');
        return next;
      });
    },
    [setSearchParams]
  );

  /** Params to send to the API: drop empty values. */
  const apiParams = useMemo(() => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined)), [params]);

  return { params, apiParams, update };
}
