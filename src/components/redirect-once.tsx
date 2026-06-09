import { Navigate, useLocation } from "@tanstack/react-router";

type AppRoute = "/" | "/auth" | "/book" | "/repairs";

export function RedirectOnce({ to }: { to: AppRoute }) {
  const location = useLocation();

  if (location.pathname !== to) {
    return <Navigate to={to} replace />;
  }

  return null;
}
