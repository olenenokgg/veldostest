import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtMoney, fmtDateTime, periodLabel } from "@/lib/format";
import { AlertTriangle, KeyRound, Package, Wrench, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/")({ component: () => <AppShell><Dashboard /></AppShell> });

function Dashboard() {
  const { isOwner, isManager, isMaster } = useAuth();

  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const now = new Date();
      const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      const start7 = new Date(now.getTime() - 7 * 86400_000).toISOString();
      const start30 = new Date(now.getTime() - 30 * 86400_000).toISOString();

      const [rentalsToday, rentals7, rentals30, sales30, repairs30, activeRentals, lowStock, upcoming] = await Promise.all([
        supabase.from("rentals").select("amount_paid").gte("created_at", startToday),
        supabase.from("rentals").select("amount_paid").gte("created_at", start7),
        supabase.from("rentals").select("amount_paid").gte("created_at", start30),
        supabase.from("product_sales").select("total").gte("created_at", start30),
        supabase.from("repairs").select("parts_cost,labor_cost,master_id,parts_qty,product:products(cost)").eq("status", "completed").gte("completed_at", start30),
        supabase.from("rentals").select("id").eq("status", "active"),
        supabase.from("products").select("id,name,stock").lte("stock", 3).order("stock"),
        supabase.from("rentals")
          .select("id,end_date,period,bike:bikes(model),customer:customers(full_name,phone)")
          .eq("status", "active").order("end_date").limit(8),
      ]);

      const sum = (rows: any[] | null, key: string) => (rows ?? []).reduce((s, r) => s + Number(r[key] ?? 0), 0);

      // Repair profit = parts charged - part cost from stock + labor*(1 - master%)
      const repairsRows = repairs30.data ?? [];
      const masterIds = Array.from(new Set(repairsRows.map((r: any) => r.master_id).filter(Boolean)));
      let percentMap: Record<string, number> = {};
      if (masterIds.length) {
        const { data: profs } = await supabase.from("profiles").select("id,master_percent").in("id", masterIds);
        percentMap = Object.fromEntries((profs ?? []).map((p: any) => [p.id, Number(p.master_percent || 0)]));
      }
      const repairsProfit = repairsRows.reduce((s, r: any) => {
        const partCost = Number(r.product?.cost || 0) * Number(r.parts_qty || 0);
        const partsMargin = Number(r.parts_cost || 0) - partCost;
        const laborMargin = Number(r.labor_cost || 0) * (1 - (percentMap[r.master_id] ?? 0) / 100);
        return s + partsMargin + laborMargin;
      }, 0);

      return {
        rentalsToday: sum(rentalsToday.data, "amount_paid"),
        rentals7: sum(rentals7.data, "amount_paid"),
        rentals30: sum(rentals30.data, "amount_paid"),
        sales30: sum(sales30.data, "total"),
        repairsProfit,
        activeRentals: activeRentals.data?.length ?? 0,
        lowStock: lowStock.data ?? [],
        upcoming: upcoming.data ?? [],
      };
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Дашборд</h1>
        <p className="text-muted-foreground mt-1">Сводка по бизнесу</p>
      </div>

      {isOwner && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Сегодня" value={fmtMoney(stats?.rentalsToday)} icon={TrendingUp} hint="доход с аренды" />
          <StatCard label="За 7 дней" value={fmtMoney(stats?.rentals7)} icon={KeyRound} hint="доход с аренды" />
          <StatCard label="За 30 дней" value={fmtMoney((stats?.rentals30 ?? 0) + (stats?.sales30 ?? 0))} icon={TrendingUp} hint="общий оборот" />
          <StatCard label="Прибыль ремонтов" value={fmtMoney(stats?.repairsProfit)} icon={Wrench} hint="за 30 дней" />
        </div>
      )}

      {(isManager && !isOwner) && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard label="Активные аренды" value={String(stats?.activeRentals ?? 0)} icon={KeyRound} />
          <StatCard label="Низкий остаток" value={String(stats?.lowStock?.length ?? 0)} icon={Package} />
          <StatCard label="Сегодня сдано" value={fmtMoney(stats?.rentalsToday)} icon={TrendingUp} />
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
                        {r.bike?.model} · {periodLabel(r.period)} · {r.customer?.phone ?? ""}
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
              {(stats?.lowStock ?? []).map((p: any) => (
                <div key={p.id} className="flex justify-between text-sm border-b last:border-0 py-1.5">
                  <span>{p.name}</span>
                  <Badge variant={p.stock === 0 ? "destructive" : "outline"}>{p.stock} шт.</Badge>
                </div>
              ))}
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
