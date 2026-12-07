import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { errorMessage } from "../api/client";
import { Field } from "../components/ui";

const DEMO = [
  ["Student", "student1@campus.edu"],
  ["Recruiter", "recruiter@acme.com"],
  ["TPO Admin", "tpo@campus.edu"],
];

export default function Login() {
  const { login, status } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (status === "authenticated") return <Navigate to="/" replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(form.email, form.password);
      navigate(location.state?.from?.pathname || "/", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm">
        <h1 className="text-xl font-semibold">Campus Placement Portal</h1>
        <p className="mb-5 text-sm text-slate-600">Sign in to continue</p>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email">
            <input
              className="input"
              type="email"
              autoComplete="username"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>
          <Field label="Password">
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </Field>
          {error && (
            <p
              className="rounded bg-red-50 p-2 text-sm text-red-700"
              role="alert"
            >
              {error}
            </p>
          )}
          <button className="btn w-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-600">
          New student?{" "}
          <Link to="/register" className="text-indigo-600 hover:underline">
            Create an account
          </Link>
        </p>
        <div className="mt-5 border-t border-slate-200 pt-4 text-xs text-slate-500">
          <p className="mb-2">
            Seeded demo accounts (fill email; password is 'Password@123'):
          </p>
          <div className="flex flex-wrap gap-2">
            {DEMO.map(([label, email]) => (
              <button
                key={email}
                type="button"
                className="btn-secondary text-xs"
                onClick={() => setForm({ ...form, email })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
