import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";

type AppRoute = "/" | "/auth" | "/book" | "/repairs";

export function RedirectOnce({ to }: { to: AppRoute }) {
  const location = useLocation();
  const navigate = useNavigate();
  const attemptedRef = useRef<string | null>(null);

  useEffect(() => {
    if (location.pathname === to) return;
    const key = `${location.pathname}->${to}`;
    if (attemptedRef.current === key) return;
    attemptedRef.current = key;
    navigate({ to, replace: true });
  }, [location.pathname, navigate, to]);

  return (
    <div className="min-h-screen flex items-center justify-center text-muted-foreground">
      Загрузка…
    </div>
  );
}
