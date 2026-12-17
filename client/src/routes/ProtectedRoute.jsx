import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { getApiErrorMessage } from "../services/api.js";

export default function ProtectedRoute({ allowedRoles }) {
  const { status, user, error, restoreSession } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return <p role="status" className="p-8 text-center text-stone-600">Restoring your session…</p>;
  }

  if (status === "error") {
    return (
      <section className="mx-auto max-w-xl p-8 text-center" role="alert">
        <p>{getApiErrorMessage(error)}</p>
        <button className="button-primary mt-4" onClick={() => void restoreSession()}>
          Try again
        </button>
      </section>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/forbidden" replace />;
  }

  return <Outlet />;
}
