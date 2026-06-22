import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtMoney, fmtDateTime, periodLabel, maskPhone } from "@/lib/format";
import { AlertTriangle, KeyRound, Package, Wrench, TrendingUp, Coins, ShoppingCart } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/")({ component: () => <AppShell><Dashboard /></AppShell> });

function Dashboard() {
  const { isOwner, isManager, isMaster } = useAuth();
  const { locationId, cityId, locations, cities } = useLocationCtx();

  // Scope: selected location → that one; else selected city → all its locations; else → all visible locations
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const allVisibleIds = locations.map((l) => l.id);
  const scopeIds: string[] = locationId
    ? [locationId]
    : (cityLocationIds.length ? cityLocationIds : allVisibleIds);

  const scopeLabel = locationId
    ? (() => {
        const l = locations.find((x) => x.id === locationId);
        const c = cities.find((x) => x.id === l?.city_id);
        return l ? `${c?.name ?? ""} · ${l.name}` : "";
      })()
    : (cities.find((c) => c.id === cityId)?.name ?? "Все пункты");

  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats", scopeIds.join(",")],
    enabled: scopeIds.length > 0,
    queryFn: async () => {
      const now = new Date();
      const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      const start7 = new Date(now.getTime() - 7 * 86400_000).toISOString();
      const start30 = new Date(now.getTime() - 30 * 86400_000).toISOString();

      const scopeSet = new Set(scopeIds);
      const inScope = (lid: string | null | undefined) => !!lid && scopeSet.has(lid);

      // Pull all rentals for last 30 days, sales for 30 days, repairs completed in 30 days, then filter client-side by scope
      const [rentals30q, sales30q, repairs30q, activeRentalsQ, lowStockQ, upcomingQ] = await Promise.all([
        supabase.from("rentals")
          .select("amount_paid,deposit_returned,damage_charge,payment_source,created_at,bike:bikes(location_id)")
          .gte("created_at", start30),
        supabase.from("product_sales")
          .select("total,quantity,unit_price,created_at,product:products(location_id,cost)")
          .gte("created_at", start30),
        supabase.from("repairs")
          .select("parts_cost,labor_cost,master_id,parts_qty,payment_source,location_id,completed_at,product:products(cost),bike:bikes(location_id)")
          .in("status", ["completed", "paid_out"]).gte("completed_at", start30),
        supabase.from("rentals")
          .select("id,bike:bikes(location_id)").eq("status", "active"),
        supabase.from("products").select("id,name,stock,location_id").lt("stock", 5).order("stock"),
        supabase.from("rentals")
          .select("id,end_date,period,bike:bikes(model,location_id),customer:customers(full_name,phone)")
          .eq("status", "active").lte("end_date", new Date(now.getTime() + 24 * 3600_000).toISOString()).order("end_date").limit(40),
      ]);

      const rentals = (rentals30q.data ?? []).filter((r: any) => inScope(r.bike?.location_id));
      const sales = (sales30q.data ?? []).filter((s: any) => inScope(s.product?.location_id));
      const repairs = (repairs30q.data ?? []).filter((r: any) => inScope(r.location_id ?? r.bike?.location_id));
      const activeRentals = (activeRentalsQ.data ?? []).filter((r: any) => inScope(r.bike?.location_id));
      const lowStock = (lowStockQ.data ?? []).filter((p: any) => inScope(p.location_id));
      const upcoming = (upcomingQ.data ?? []).filter((r: any) => inScope(r.bike?.location_id)).slice(0, 8);

      const sumBy = (rows: any[], key: string, since?: string) =>
        rows.filter((r) => !since || r.created_at >= since).reduce((s, r) => s + Number(r[key] ?? 0), 0);

      const rentalsToday = sumBy(rentals, "amount_paid", startToday);
      const rentals7 = sumBy(rentals, "amount_paid", start7);
      const rentals30 = sumBy(rentals, "amount_paid");
      const damages30 = rentals.reduce((s, r) => s + Number(r.damage_charge ?? 0), 0);

      const sales30 = sales.reduce((s: number, r: any) => s + Number(r.total ?? 0), 0);
      const salesProfit = sales.reduce((s: number, r: any) => {
        const cost = Number(r.product?.cost ?? 0) * Number(r.quantity ?? 0);
        return s + (Number(r.total ?? 0) - cost);
      }, 0);

      // Repair profit = parts margin + labor margin (after master percent)
      const masterIds = Array.from(new Set(repairs.map((r: any) => r.master_id).filter(Boolean)));
      let percentMap: Record<string, number> = {};
      if (masterIds.length) {
        const { data: profs } = await supabase.from("profiles").select("id,master_percent").in("id", masterIds);
        percentMap = Object.fromEntries((profs ?? []).map((p: any) => [p.id, Number(p.master_percent || 0)]));
      }
      const repairsRevenue = repairs.reduce((s, r: any) => s + Number(r.parts_cost ?? 0) + Number(r.labor_cost ?? 0), 0);
      const repairsProfitRaw = repairs.reduce((s, r: any) => {
        const partCost = Number(r.product?.cost || 0) * Number(r.parts_qty || 0);
        const partsMargin = Number(r.parts_cost || 0) - partCost;
        const laborMargin = Number(r.labor_cost || 0) * (1 - (percentMap[r.master_id] ?? 0) / 100);
        return s + partsMargin + laborMargin;
      }, 0);

      // Комиссии: QR 7%; Яндекс.Про — последовательно -5%, затем -7% от остатка (≈11.65%)
      const yandexProNetMultiplier = 0.95 * 0.93;
      const commissionAmount = (src: string | null | undefined, amount: number) => {
        if (src === "yandex_pro") return amount * (1 - yandexProNetMultiplier);
        if (src === "qr") return amount * 0.07;
        return 0;
      };
      const rentalsCommission = rentals.reduce(
        (s: number, r: any) => s + commissionAmount(r.payment_source, Number(r.amount_paid ?? 0)), 0,
      );
      const repairsCommission = repairs.reduce(
        (s: number, r: any) => s + commissionAmount(r.payment_source, Number(r.parts_cost ?? 0) + Number(r.labor_cost ?? 0)), 0,
      );
      const rentalsNet30 = rentals30 - rentalsCommission;
      const repairsProfit = repairsProfitRaw - repairsCommission;

      const turnover30 = rentals30 + sales30 + repairsRevenue + damages30;
      const totalProfit30 = rentalsNet30 + damages30 + salesProfit + repairsProfit;

      return {
        rentalsToday, rentals7, rentals30, damages30,
        sales30, salesProfit,
        repairsRevenue, repairsProfit,
        turnover30, totalProfit30,
        activeRentals: activeRentals.length,
        lowStock, upcoming,
      };
    },
  });

  const noScope = scopeIds.length === 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Дашборд</h1>
        <p className="text-muted-foreground mt-1">
          {noScope ? "Сначала добавьте город и пункт выдачи" : `Сводка: ${scopeLabel} · за 30 дней`}
        </p>
      </div>

      {isOwner && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Сегодня (аренда)" value={fmtMoney(stats?.rentalsToday)} icon={TrendingUp} />
            <StatCard label="За 7 дней (аренда)" value={fmtMoney(stats?.rentals7)} icon={KeyRound} />
            <StatCard label="Оборот 30 дней" value={fmtMoney(stats?.turnover30)} icon={TrendingUp} hint="аренда + продажи + ремонты" />
            <StatCard label="Чистая прибыль 30 дней" value={fmtMoney(stats?.totalProfit30)} icon={Coins} hint="за вычетом себестоимости" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Аренда 30 дней" value={fmtMoney(stats?.rentals30)} icon={KeyRound} />
            <StatCard label="Продажи 30 дней" value={fmtMoney(stats?.sales30)} icon={ShoppingCart} hint={`прибыль ${fmtMoney(stats?.salesProfit)}`} />
            <StatCard label="Ремонты 30 дней" value={fmtMoney(stats?.repairsRevenue)} icon={Wrench} hint={`прибыль ${fmtMoney(stats?.repairsProfit)}`} />
            <StatCard label="Активных аренд" value={String(stats?.activeRentals ?? 0)} icon={KeyRound} />
          </div>
        </>
      )}

      {(isManager && !isOwner) && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard label="Сегодня (аренда)" value={fmtMoney(stats?.rentalsToday)} icon={TrendingUp} />
          <StatCard label="Активных аренд" value={String(stats?.activeRentals ?? 0)} icon={KeyRound} />
          <StatCard label="Низкий остаток" value={String(stats?.lowStock?.length ?? 0)} icon={Package} />
        </div>
      )}

      {(isOwner || isManager) && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-warning" /> Скоро возврат</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {(stats?.upcoming ?? []).length === 0 && <p className="text-sm text-muted-foreground">Активных аренд нет</p>}
              {(stats?.upcoming ?? []).map((r: any) => {
                const end = new Date(r.end_date);
                const overdue = end < new Date();
                return (
                  <div key={r.id} className="flex items-start justify-between gap-3 border-b last:border-0 pb-3 last:pb-0">
                    <div>
                      <div className="font-medium">{r.customer?.full_name ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.bike?.model} · {periodLabel(r.period)} · {isOwner ? (r.customer?.phone ?? "") : maskPhone(r.customer?.phone)}
                      </div>
                    </div>
                    <Badge variant={overdue ? "destructive" : "secondary"}>{fmtDateTime(r.end_date)}</Badge>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Package className="h-4 w-4" /> Низкий остаток</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {(stats?.lowStock ?? []).length === 0 && <p className="text-sm text-muted-foreground">Все позиции в норме</p>}
              {(stats?.lowStock ?? []).map((p: any) => {
                const critical = p.stock <= 1;
                return (
                <div key={p.id} className="flex justify-between text-sm border-b last:border-0 py-1.5">
                  <span>{p.name}</span>
                  <Badge
                    variant={critical ? "destructive" : "outline"}
                    className={!critical ? "border-orange-500 text-orange-700 dark:text-orange-300" : ""}
                  >{p.stock} шт.</Badge>
                </div>
              );})}
            </CardContent>
          </Card>
        </div>
      )}

      {isMaster && !isOwner && !isManager && (
        <Card>
          <CardHeader><CardTitle>Ваши ремонты</CardTitle></CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-sm">Перейдите в раздел «Ремонты», чтобы добавить новую работу.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function StatCard({ label, value, icon: Icon, hint }: { label: string; value: string; icon: any; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">{label}</span>
          <Icon className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="mt-2 text-2xl font-bold">{value}</div>
        {hint && <div className="text-xs text-muted-foreground mt-1">{hint}</div>}
      </CardContent>
    </Card>
  );
}
