import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import ProtectedRoute from './auth/ProtectedRoute';
import Layout from './components/Layout';
import { Spinner } from './components/States';
import Login from './pages/Login';
import Register from './pages/Register';
import Jobs from './pages/Jobs';
import JobDetail from './pages/JobDetail';
import JobForm from './pages/JobForm';
import MyApplications from './pages/MyApplications';
import Profile from './pages/Profile';
import Students from './pages/Students';
import Approvals from './pages/Approvals';
import Users from './pages/Users';
import Companies from './pages/Companies';
import AuditLog from './pages/AuditLog';
import Overview from './pages/Overview';
import Notifications from './pages/Notifications';

/** Landing page after login depends on what the user is allowed to do. */
function Home() {
  const { status, can } = useAuth();
  if (status === 'loading') return <Spinner label="Restoring session" />;
  if (status !== 'authenticated') return <Navigate to="/login" replace />;
  if (can('stats:read')) return <Navigate to="/overview" replace />;
  return <Navigate to="/jobs" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/" element={<Home />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/notifications" element={<Notifications />} />

          <Route element={<ProtectedRoute anyOf={['job:read']} />}>
            <Route path="/jobs" element={<Jobs />} />
            <Route path="/jobs/:id" element={<JobDetail />} />
          </Route>
          <Route element={<ProtectedRoute anyOf={['job:create']} />}>
            <Route path="/jobs/new" element={<JobForm />} />
            <Route path="/jobs/:id/edit" element={<JobForm />} />
          </Route>
          <Route element={<ProtectedRoute anyOf={['application:read_own']} />}>
            <Route path="/applications" element={<MyApplications />} />
          </Route>
          <Route element={<ProtectedRoute anyOf={['profile:read_own']} />}>
            <Route path="/profile" element={<Profile />} />
          </Route>
          <Route element={<ProtectedRoute anyOf={['student:read']} />}>
            <Route path="/students" element={<Students />} />
          </Route>
          <Route element={<ProtectedRoute anyOf={['job:approve']} />}>
            <Route path="/approvals" element={<Approvals />} />
          </Route>
          <Route element={<ProtectedRoute anyOf={['user:manage']} />}>
            <Route path="/users" element={<Users />} />
          </Route>
          <Route element={<ProtectedRoute anyOf={['company:manage']} />}>
            <Route path="/companies" element={<Companies />} />
          </Route>
          <Route element={<ProtectedRoute anyOf={['audit:read']} />}>
            <Route path="/audit" element={<AuditLog />} />
          </Route>
          <Route element={<ProtectedRoute anyOf={['stats:read']} />}>
            <Route path="/overview" element={<Overview />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
