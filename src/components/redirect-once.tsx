import { Navigate, useLocation, useNavigate } from "@tanstack/react-router";

type AppRoute = "/" | "/auth" | "/book" | "/repairs";

export function RedirectOnce({ to }: { to: AppRoute }) {
  const location = useLocation();
  const navigate = useNavigate();

  if (location.pathname !== to) {
    return <Navigate to={to} replace />;
  }

  void navigate;
  return null;
}
