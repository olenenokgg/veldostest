import { Link, useLocation } from "@tanstack/react-router";
import { ReactNode, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { useRealtimeSync } from "@/hooks/use-realtime-sync";
import { RedirectOnce } from "@/components/redirect-once";
import { Bike, Calendar, LogOut, UserCircle, LayoutGrid, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ClientCityProvider, useClientCity } from "@/lib/client-city";

function CitySelector() {
  const { cities, cityId, setCityId } = useClientCity();
  if (!cities.length) return null;
  return (
    <Select value={cityId ?? undefined} onValueChange={(v) => setCityId(v)}>
      <SelectTrigger className="h-9 w-[160px]">
        <MapPin className="h-4 w-4 mr-1 text-primary" />
        <SelectValue placeholder="Город" />
      </SelectTrigger>
      <SelectContent>
        {cities.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ClientShell({ children }: { children: ReactNode }) {
  return (
    <ClientCityProvider>
      <ClientShellInner>{children}</ClientShellInner>
    </ClientCityProvider>
  );
}

function ClientShellInner({ children }: { children: ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const [authTimedOut, setAuthTimedOut] = useState(false);
  const loc = useLocation();
  useRealtimeSync();

  useEffect(() => {
    if (!loading) {
      setAuthTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => setAuthTimedOut(true), 6500);
    return () => window.clearTimeout(timer);
  }, [loading]);

  if (loading && authTimedOut) return <RedirectOnce to="/auth" />;
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Загрузка…
      </div>
    );
  }

  if (!user) return <RedirectOnce to="/auth" />;

  const items = [
    { to: "/catalog", label: "Каталог", icon: LayoutGrid },
    { to: "/book", label: "Забронировать", icon: Bike },
    { to: "/my-bookings", label: "Мои аренды", icon: Calendar },
    { to: "/profile", label: "Профиль", icon: UserCircle },
  ];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between gap-4">
          <Link to="/book" className="flex items-center gap-2 font-semibold">
            <Bike className="h-5 w-5 text-primary" /> Велдос
          </Link>
          <nav className="flex items-center gap-1">
            {items.map((it) => {
              const Icon = it.icon;
              const active = loc.pathname === it.to;
              return (
                <Link
                  key={it.to}
                  to={it.to}
                  className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-accent text-foreground/80"
                  }`}
                >
                  <Icon className="h-4 w-4" /> <span className="hidden sm:inline">{it.label}</span>
                </Link>
              );
            })}
            <CitySelector />
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut className="h-4 w-4" />
            </Button>
          </nav>
        </div>
      </header>
      <main className="max-w-6xl mx-auto p-6">{children}</main>
    </div>
  );
}
