import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useFetch } from '../hooks/useFetch';

/**
 * Navigation is built from the user's PERMISSIONS (from GET /auth/me), not
 * from their role name. A link appears only if the user holds a permission
 * that the target page needs.
 */
const NAV = [
  { to: '/overview', label: 'Overview', anyOf: ['stats:read'] },
  { to: '/approvals', label: 'Approvals', anyOf: ['job:approve'] },
  { to: '/jobs', label: 'Jobs', anyOf: ['job:read'] },
  { to: '/applications', label: 'My applications', anyOf: ['application:read_own'] },
  { to: '/students', label: 'Students', anyOf: ['student:read'] },
  { to: '/companies', label: 'Companies', anyOf: ['company:manage'] },
  { to: '/users', label: 'Users', anyOf: ['user:manage'] },
  { to: '/audit', label: 'Audit log', anyOf: ['audit:read'] },
  { to: '/profile', label: 'Profile', anyOf: ['profile:read_own'] },
];

const ROLE_LABEL = { STUDENT: 'Student', RECRUITER: 'Recruiter', TPO_ADMIN: 'TPO Admin' };

export default function Layout() {
  const { user, logout, canAny } = useAuth();
  const navigate = useNavigate();
  const { data: notif } = useFetch('/notifications/me', { limit: 1, unreadOnly: true });

  const linkClass = ({ isActive }) =>
    `rounded px-3 py-1.5 text-sm ${isActive ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-200'}`;

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
          <span className="font-semibold text-indigo-700">Placement Portal</span>
          <nav className="flex flex-1 flex-wrap gap-1">
            {NAV.filter((n) => canAny(...n.anyOf)).map((n) => (
              <NavLink key={n.to} to={n.to} className={linkClass}>
                {n.label}
              </NavLink>
            ))}
            <NavLink to="/notifications" className={linkClass}>
              Notifications
              {notif?.meta?.unread > 0 && (
                <span className="ml-1 rounded-full bg-red-500 px-1.5 text-xs text-white">{notif.meta.unread}</span>
              )}
            </NavLink>
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-slate-600">
              {user.fullName} · <span className="font-medium">{ROLE_LABEL[user.role] || user.role}</span>
              {user.recruiter?.company && <> · {user.recruiter.company.name}</>}
            </span>
            <button
              className="btn-secondary"
              onClick={async () => {
                await logout();
                navigate('/login');
              }}
            >
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
