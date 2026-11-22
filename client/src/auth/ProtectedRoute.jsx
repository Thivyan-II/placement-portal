import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { Spinner } from '../components/States';

/**
 * Route guard. `anyOf` lists permissions; holding any one of them opens the route.
 * This only decides what the UI renders - every API call is still authorised
 * by the server, which is the actual security boundary.
 */
export default function ProtectedRoute({ anyOf }) {
  const { status, canAny } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <Spinner label="Restoring session" />;
  if (status !== 'authenticated') return <Navigate to="/login" replace state={{ from: location }} />;
  if (anyOf && !canAny(...anyOf)) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center">
        <h1 className="text-xl font-semibold">Not available for your role</h1>
        <p className="mt-2 text-slate-600">Your account does not have access to this page.</p>
      </div>
    );
  }
  return <Outlet />;
}
