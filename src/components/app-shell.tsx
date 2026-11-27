import { Link, useLocation } from "@tanstack/react-router";
import { ReactNode, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { useRealtimeSync } from "@/hooks/use-realtime-sync";
import { RedirectOnce } from "@/components/redirect-once";
import {
  Bike,
  LayoutDashboard,
  KeyRound,
  Package,
  Wrench,
  Users,
  LogOut,
  Shield,
  UserCircle,
  Activity,
  FileText,
  MapPin,
  BatteryCharging,
  Tag,
  PackagePlus,
  Wallet,
  FileSignature,
  ClipboardCheck,
  CalendarDays,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LocationProvider, useLocationCtx } from "@/lib/location-context";

const items = [
  { to: "/", label: "Дашборд", icon: LayoutDashboard, roles: ["owner", "manager"] },

  { to: "/rentals", label: "Аренды", icon: KeyRound, roles: ["owner", "manager"] },
  { to: "/bikes", label: "Велосипеды", icon: Bike, roles: ["owner", "manager"] },
  { to: "/schedule", label: "График работы", icon: CalendarDays, roles: ["owner", "boss", "manager", "repair_master"] },
  { to: "/batteries", label: "Аккумуляторы", icon: BatteryCharging, roles: ["owner", "manager"] },
  { to: "/shop", label: "Склад", icon: Package, roles: ["owner", "manager", "repair_master"] },
  { to: "/receiving", label: "Приёмка", icon: PackagePlus, roles: ["owner", "manager"] },
  { to: "/bike-sales", label: "Продажа велосипедов", icon: Tag, roles: ["owner", "manager"] },
  { to: "/repairs", label: "Ремонты", icon: Wrench, roles: ["owner", "manager", "repair_master"] },
  { to: "/customers", label: "Клиенты", icon: Users, roles: ["owner", "manager"] },
  { to: "/expenses", label: "Прочие расходы", icon: Wallet, roles: ["owner", "manager"] },
  { to: "/shift-report", label: "Отчёт за смену", icon: ClipboardCheck, roles: ["owner", "manager"] },
  { to: "/reports", label: "Отчёты", icon: FileText, roles: ["owner"] },
  { to: "/contract-templates", label: "Шаблоны договоров", icon: FileSignature, roles: ["owner"] },

  { to: "/team", label: "Сотрудники", icon: Shield, roles: ["owner"] },
  { to: "/activity", label: "Журнал действий", icon: Activity, roles: ["owner", "boss", "manager"] },
  { to: "/profile", label: "Профиль", icon: UserCircle, roles: ["owner", "manager"] },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <LocationProvider>
      <AppShellInner>{children}</AppShellInner>
    </LocationProvider>
  );
}

function CityLocationSwitcher() {
  const { cities, locations, cityId, locationId, setCity, setLocation } = useLocationCtx();
  const cityLocs = locations.filter((l) => l.city_id === cityId);
  if (cities.length === 0) {
    return (
      <div className="text-xs text-muted-foreground flex items-center gap-1">
        <MapPin className="h-3 w-3" /> Нет доступных пунктов
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <MapPin className="h-4 w-4 text-muted-foreground" />
      <Select value={cityId ?? ""} onValueChange={(v) => setCity(v)}>
        <SelectTrigger className="h-8 w-36">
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
      <Select
        value={locationId ?? ""}
        onValueChange={(v) => setLocation(v)}
        disabled={cityLocs.length === 0}
      >
        <SelectTrigger className="h-8 w-44">
          <SelectValue placeholder={cityLocs.length === 0 ? "Нет пунктов" : "Пункт"} />
        </SelectTrigger>
        <SelectContent>
          {cityLocs.map((l) => (
            <SelectItem key={l.id} value={l.id}>
              {l.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function CurrentUserBadge() {
  const { user, roles } = useAuth();
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
      if (!cancelled) setName(data?.full_name ?? null);
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  if (!user) return null;
  const roleLabel = roles
    .map((r) => ({ boss: "BOSS CRM", owner: roles.includes("boss") ? "" : "Владелец", manager: "Менеджер", repair_master: "Мастер" } as Record<string, string>)[r])
    .filter(Boolean).join(", ");
  return (
    <div className="flex items-center gap-2 text-sm">
      <UserCircle className="h-4 w-4 text-muted-foreground" />
      <span className="font-medium">{name || user.email}</span>
      {roleLabel && <span className="text-xs text-muted-foreground">{roleLabel}</span>}
    </div>
  );
}

function AppShellInner({ children }: { children: ReactNode }) {
  const { user, loading, rolesLoading, roles, signOut } = useAuth();
  const [authTimedOut, setAuthTimedOut] = useState(false);
  const loc = useLocation();
  useRealtimeSync();

  useEffect(() => {
    if (!loading) {
      setAuthTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => setAuthTimedOut(true), 3000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  if (loading && authTimedOut) return <RedirectOnce to="/auth" />;
  if (loading)
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Загрузка…
      </div>
    );
  if (!user) return <RedirectOnce to="/auth" />;
  if (!rolesLoading && roles.length === 0) return <RedirectOnce to="/book" />;
  if (
    !rolesLoading &&
    !roles.includes("owner") &&
    !roles.includes("manager") &&
    roles.includes("repair_master") &&
    loc.pathname !== "/repairs" &&
    loc.pathname !== "/schedule" &&
    loc.pathname !== "/shop"
  ) {
    return <RedirectOnce to="/repairs" />;
  }

  const visible = items
    .filter((i) => i.roles.some((r) => roles.includes(r)))
    // Шаблоны договоров доступны только главному владельцу
    .filter(
      (i) =>
        i.to !== "/contract-templates" ||
        (user.email ?? "").toLowerCase() === "divanenkogm@gmail.com",
    );

  return (
    <div className="h-screen flex overflow-hidden bg-background">
      <aside className="hidden md:flex w-64 flex-col bg-sidebar text-sidebar-foreground">
        <div className="px-6 py-5 flex items-center gap-2 text-lg font-semibold border-b border-sidebar-border">
          <Bike className="h-5 w-5 text-primary" /> Велдос
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visible.map((it) => {
            const active = loc.pathname === it.to;
            const Icon = it.icon;
            return (
              <Link
                key={it.to}
                to={it.to}
                className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                  active
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "hover:bg-sidebar-accent text-sidebar-foreground/80"
                }`}
              >
                <Icon className="h-4 w-4" /> {it.label}
              </Link>
            );
          })}
        </nav>
        <div className="p-3 border-t border-sidebar-border space-y-2">
          <div className="px-3 text-xs text-sidebar-foreground/60">
            {user.email}
            <div className="mt-0.5 text-sidebar-foreground/40">
              {roles
                .map(
                  (r) => ({ boss: "BOSS CRM", owner: roles.includes("boss") ? "" : "Владелец", manager: "Менеджер", repair_master: "Мастер" } as Record<string, string>)[r],
                )
                .filter(Boolean).join(", ")}
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground"
            onClick={signOut}
          >
            <LogOut className="h-4 w-4 mr-2" /> Выйти
          </Button>
        </div>
      </aside>

      {/* mobile bar — scrollable so every role's menu items stay reachable */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-sidebar text-sidebar-foreground border-t border-sidebar-border overflow-x-auto">
        <div className="flex py-2 px-2 gap-1 min-w-max">
          {visible.map((it) => {
            const Icon = it.icon;
            const active = loc.pathname === it.to;
            return (
              <Link
                key={it.to}
                to={it.to}
                className={`flex flex-col items-center text-[10px] px-3 shrink-0 ${active ? "text-primary" : "text-sidebar-foreground/70"}`}
              >
                <Icon className="h-5 w-5 mb-0.5" />
                {it.label}
              </Link>
            );
          })}
        </div>
      </div>

      <main className="flex-1 min-w-0 overflow-auto pb-20 md:pb-0">
        <div className="border-b bg-card/50 px-6 md:px-8 py-3 sticky top-0 z-20 backdrop-blur flex items-center justify-between gap-3 flex-wrap">
          <CityLocationSwitcher />
          <CurrentUserBadge />
        </div>
        <div className="max-w-7xl mx-auto p-6 md:p-8">{children}</div>
      </main>
    </div>
  );
}
