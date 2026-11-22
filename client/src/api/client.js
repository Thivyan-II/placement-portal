import axios from 'axios';

/**
 * API base URL comes from the build-time environment (VITE_API_URL), so the
 * same code talks to localhost in development and to Render in production.
 */
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '');

/*
 * TOKEN STORAGE DECISION (see README, "Architectural decisions"):
 *  - Access token: kept in memory only (a module variable). An XSS payload
 *    cannot read it from storage, and it dies with the tab. It lives 15 minutes.
 *  - Refresh token: localStorage, so a page reload can restore the session.
 *    This IS readable by injected script (the XSS trade-off). It is mitigated
 *    server-side: refresh tokens are single-use (rotated) and re-use of an old
 *    one revokes every session of that user. The alternative, an httpOnly
 *    cookie, would remove the XSS exposure but needs SameSite=None cross-site
 *    cookies between Netlify and Render, CSRF protection, and CORS credentials.
 */
const REFRESH_KEY = 'placement.refreshToken';
let accessToken = null;
let logoutHandler = () => {};

export const tokens = {
  get access() {
    return accessToken;
  },
  get refresh() {
    try {
      return localStorage.getItem(REFRESH_KEY);
    } catch {
      return null;
    }
  },
  set({ accessToken: a, refreshToken: r }) {
    accessToken = a;
    try {
      if (r) localStorage.setItem(REFRESH_KEY, r);
    } catch {
      /* storage unavailable: session lasts until reload */
    }
  },
  clear() {
    accessToken = null;
    try {
      localStorage.removeItem(REFRESH_KEY);
    } catch {
      /* ignore */
    }
  },
};

/** AuthContext registers what to do when the session cannot be refreshed. */
export function onSessionExpired(fn) {
  logoutHandler = fn;
}

export const api = axios.create({ baseURL: API_URL, timeout: 20000 });

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

/*
 * SINGLE-FLIGHT REFRESH.
 * If five requests fail with 401 at once, only ONE POST /auth/refresh is sent;
 * the other four await the same promise and then retry with the new token.
 * Sending five refreshes would present the same single-use refresh token five
 * times, which the server treats as token theft and revokes the session.
 */
let refreshInFlight = null;

export function refreshAccessToken() {
  if (!refreshInFlight) {
    const refreshToken = tokens.refresh;
    if (!refreshToken) return Promise.reject(new Error('No refresh token'));
    // Plain axios (not `api`) so this call never passes through the interceptor below.
    refreshInFlight = axios
      .post(`${API_URL}/auth/refresh`, { refreshToken })
      .then(({ data }) => {
        tokens.set(data);
        return data.accessToken;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

const NO_REFRESH = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const eligible = status === 401 && original && !original._retried && !NO_REFRESH.some((p) => original.url?.startsWith(p));

    if (!eligible || !tokens.refresh) return Promise.reject(error);

    original._retried = true; // a retried request that 401s again must not loop
    try {
      const newToken = await refreshAccessToken();
      original.headers.Authorization = `Bearer ${newToken}`;
      return api(original);
    } catch {
      // Refresh failed (expired, revoked, reused): clean logout, no retry loop.
      tokens.clear();
      logoutHandler();
      return Promise.reject(error);
    }
  }
);

/** Human-readable message from the API's uniform error shape. */
export function errorMessage(err) {
  const e = err?.response?.data?.error;
  if (e) {
    if (e.code === 'VALIDATION_ERROR' && Array.isArray(e.details)) {
      return `${e.message}: ${e.details.map((d) => d.message).join('; ')}`;
    }
    if (Array.isArray(e.details) && e.details.every((d) => typeof d === 'string')) {
      return `${e.message}: ${e.details.join('; ')}`;
    }
    return e.message;
  }
  if (err?.code === 'ERR_NETWORK') return 'Cannot reach the server. Check your connection or that the API is running.';
  return err?.message || 'Something went wrong';
}

export function errorInfo(err) {
  const e = err?.response?.data?.error;
  return { status: err?.response?.status, code: e?.code, requestId: e?.requestId, message: errorMessage(err) };
}

/** Fetch a resume through the authenticated API (resumes are not public files) and open it. */
export async function openResume(studentId) {
  const res = await api.get(`/students/${studentId}/resume`, { responseType: 'blob' });
  const url = URL.createObjectURL(res.data);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
