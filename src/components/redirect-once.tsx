import { useEffect, useRef } from "react";
import { Navigate, useLocation, useNavigate } from "@tanstack/react-router";

type AppRoute = "/" | "/auth" | "/book" | "/repairs";

export function RedirectOnce({ to }: { to: AppRoute }) {
  const location = useLocation();
  const navigate = useNavigate();
  const attemptedRef = useRef<string | null>(null);
  const key = `${location.pathname}->${to}`;

  useEffect(() => {
    if (location.pathname === to) return;
    if (attemptedRef.current === key) return;
    attemptedRef.current = key;
    navigate({ to, replace: true });
  }, [key, location.pathname, navigate, to]);

  if (attemptedRef.current === key && location.pathname !== to) {
    return <Navigate to={to} replace />;
  }

  return (
    <div className="min-h-screen flex items-center justify-center text-muted-foreground">
      Загрузка…
    </div>
  );
}
