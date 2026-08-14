import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fmtMoney, fmtDateTime, periodLabel, maskPhone } from "@/lib/format";
import { AlertTriangle, KeyRound, Package, Wrench, TrendingUp, Coins, ShoppingCart, Clock, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useLocationCtx } from "@/lib/location-context";
import { toast } from "sonner";

const PAYMENT_SOURCES = [
  { value: "yandex_pro", label: "Яндекс.Про" },
  { value: "qr", label: "QR" },
  { value: "cash", label: "Наличные" },
];
const sourceLabel = (s?: string | null) => PAYMENT_SOURCES.find((x) => x.value === s)?.label ?? "—";

export const Route = createFileRoute("/")({ component: () => <AppShell><Dashboard /></AppShell> });

function Dashboard() {
  const { isOwner, isManager, isMaster } = useAuth();
  const { locationId, cityId, locations, cities } = useLocationCtx();
  const qc = useQueryClient();
  const [extending, setExtending] = useState<any | null>(null);
  const [returning, setReturning] = useState<any | null>(null);
  const [upcomingPage, setUpcomingPage] = useState(1);
  const UPCOMING_PAGE_SIZE = 10;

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
      const [rentals30q, sales30q, repairs30q, activeRentalsQ, lowStockQ, upcomingQ, bikeSales30q] = await Promise.all([
        supabase.from("rentals")
          .select("amount_paid,deposit_returned,damage_charge,other_charge,payment_source,created_at,bike:bikes(location_id)")
          .gte("created_at", start30),
        supabase.from("product_sales")
          .select("total,quantity,unit_price,payment_source,created_at,product:products(location_id,cost)")
          .gte("created_at", start30),
        supabase.from("repairs")
          .select("parts_cost,labor_cost,master_id,parts_qty,payment_source,location_id,completed_at,product:products(cost),bike:bikes(location_id)")
          .in("status", ["completed", "paid_out"]).gte("completed_at", start30),
        supabase.from("rentals")
          .select("id,bike:bikes(location_id)").eq("status", "active"),
        supabase.from("products").select("id,name,stock,location_id").lt("stock", 5).order("stock"),
        supabase.from("rentals")
          .select("id,bike_id,end_date,period,deposit,amount_paid,notes,payment_source,bike:bikes(model,location_id),customer:customers(full_name,phone)")
          .eq("status", "active").lte("end_date", new Date(now.getTime() + 24 * 3600_000).toISOString()).order("end_date").limit(1000),
        supabase.from("sale_bike_sales")
          .select("total,quantity,unit_price,payment_source,created_at,sale_bike:sale_bikes(location_id,cost)")
          .gte("created_at", start30),
      ]);

      const rentals = (rentals30q.data ?? []).filter((r: any) => inScope(r.bike?.location_id));
      const sales = (sales30q.data ?? []).filter((s: any) => inScope(s.product?.location_id));
      const repairs = (repairs30q.data ?? []).filter((r: any) => inScope(r.location_id ?? r.bike?.location_id));
      const activeRentals = (activeRentalsQ.data ?? []).filter((r: any) => inScope(r.bike?.location_id));
      const lowStock = (lowStockQ.data ?? []).filter((p: any) => inScope(p.location_id));
      const upcoming = (upcomingQ.data ?? []).filter((r: any) => inScope(r.bike?.location_id));
      const bikeSales = (bikeSales30q.data ?? []).filter((s: any) => inScope(s.sale_bike?.location_id));

      const sumBy = (rows: any[], key: string, since?: string) =>
        rows.filter((r) => !since || r.created_at >= since).reduce((s, r) => s + Number(r[key] ?? 0), 0);

      const rentalsToday = sumBy(rentals, "amount_paid", startToday);
      const rentals7 = sumBy(rentals, "amount_paid", start7);
      const rentals30 = sumBy(rentals, "amount_paid");
      const damages30 = rentals.reduce((s, r) => s + Number(r.damage_charge ?? 0), 0);
      const other30 = rentals.reduce((s, r) => s + Number(r.other_charge ?? 0), 0);

      // Комиссии: Яндекс.Про — 5%, QR — 0.8%
      const commissionAmount = (src: string | null | undefined, amount: number) => {
        if (src === "yandex_pro") return amount * 0.05;
        if (src === "qr") return amount * 0.008;
        return 0;
      };

      const rentalsCommission = rentals.reduce(
        (s: number, r: any) => s + commissionAmount(r.payment_source, Number(r.amount_paid ?? 0)), 0,
      );
      const rentalsNet30 = rentals30 - rentalsCommission;

      const sales30 = sales.reduce((s: number, r: any) => s + Number(r.total ?? 0), 0);
      const salesCommission = sales.reduce((s: number, r: any) => s + commissionAmount(r.payment_source, Number(r.total ?? 0)), 0);
      const salesProfit = sales.reduce((s: number, r: any) => {
        const cost = Number(r.product?.cost ?? 0) * Number(r.quantity ?? 0);
        return s + (Number(r.total ?? 0) - cost);
      }, 0) - salesCommission;

      const bikeSales30 = bikeSales.reduce((s: number, r: any) => s + Number(r.total ?? 0), 0);
      const bikeSalesCommission = bikeSales.reduce((s: number, r: any) => s + commissionAmount(r.payment_source, Number(r.total ?? 0)), 0);
      const bikeSalesProfit = bikeSales.reduce((s: number, r: any) => {
        const cost = Number(r.sale_bike?.cost ?? 0) * Number(r.quantity ?? 0);
        return s + (Number(r.total ?? 0) - cost);
      }, 0) - bikeSalesCommission;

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
      const repairsCommission = repairs.reduce(
        (s: number, r: any) => s + commissionAmount(r.payment_source, Number(r.parts_cost ?? 0) + Number(r.labor_cost ?? 0)), 0,
      );
      const repairsProfit = repairsProfitRaw - repairsCommission;

      const turnover30 = rentals30 + sales30 + bikeSales30 + repairsRevenue + damages30 + other30;
      const totalProfit30 = rentalsNet30 + damages30 + other30 + salesProfit + repairsProfit + bikeSalesProfit;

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

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    qc.invalidateQueries({ queryKey: ["rentals"] });
    qc.invalidateQueries({ queryKey: ["bikes"] });
  };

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
              {(() => {
                const all = stats?.upcoming ?? [];
                const totalPages = Math.max(1, Math.ceil(all.length / UPCOMING_PAGE_SIZE));
                const page = Math.min(upcomingPage, totalPages);
                const pageItems = all.slice((page - 1) * UPCOMING_PAGE_SIZE, page * UPCOMING_PAGE_SIZE);
                return (
                  <>
                    {pageItems.map((r: any) => {
                      const end = new Date(r.end_date);
                      const overdue = end < new Date();
                      return (
                        <div key={r.id} className="flex flex-col gap-2 border-b last:border-0 pb-3 last:pb-0">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-medium">{r.customer?.full_name ?? "—"}</div>
                              <div className="text-xs text-muted-foreground">
                                {r.bike?.model} · {periodLabel(r.period)} · {r.customer?.phone ?? ""}
                              </div>
                              <div className="text-xs text-muted-foreground">Способ оплаты: {sourceLabel(r.payment_source)}</div>
                            </div>
                            <Badge variant={overdue ? "destructive" : "secondary"}>{fmtDateTime(r.end_date)}</Badge>
                          </div>
                          <div className="flex gap-2">
                            <Button size="sm" variant="outline" onClick={() => setExtending(r)}>
                              <Clock className="h-3.5 w-3.5 mr-1" /> Продлить
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setReturning(r)}>
                              <Check className="h-3.5 w-3.5 mr-1" /> Завершить
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                    {totalPages > 1 && (
                      <div className="flex items-center justify-between pt-2">
                        <div className="text-xs text-muted-foreground">
                          Всего: {all.length} · Стр. {page} из {totalPages}
                        </div>
                        <div className="flex items-center gap-1 flex-wrap">
                          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setUpcomingPage(page - 1)}>‹</Button>
                          {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                            <Button
                              key={n}
                              size="sm"
                              variant={n === page ? "default" : "outline"}
                              onClick={() => setUpcomingPage(n)}
                            >
                              {n}
                            </Button>
                          ))}
                          <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setUpcomingPage(page + 1)}>›</Button>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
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

      <QuickExtendDialog rental={extending} onClose={() => setExtending(null)} onDone={() => { setExtending(null); refresh(); }} />
      <QuickReturnDialog rental={returning} onClose={() => setReturning(null)} onDone={() => { setReturning(null); refresh(); }} />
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

function QuickExtendDialog({ rental, onClose, onDone }: { rental: any; onClose: () => void; onDone: () => void }) {
  const [days, setDays] = useState("7");
  const [extra, setExtra] = useState("0");
  const [note, setNote] = useState("");
  const [payment, setPayment] = useState<string>("cash");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (rental) {
      setDays("7"); setExtra("0"); setNote("");
      setPayment(rental.payment_source ?? "cash");
    }
  }, [rental]);
  if (!rental) return null;

  const submit = async () => {
    setBusy(true);
    const newEnd = new Date(new Date(rental.end_date).getTime() + (Number(days) || 0) * 86400_000).toISOString();
    const paymentLabel = PAYMENT_SOURCES.find((p) => p.value === payment)?.label ?? payment;
    let mergedNotes = rental.notes ?? "";
    if (note.trim() || payment) {
      const stamp = new Date().toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
      const parts = [`+${Number(days) || 0} дн.`, `оплата: ${paymentLabel}`];
      if (note.trim()) parts.push(note.trim());
      const line = `[Продление ${stamp}, ${parts.join(", ")}]`;
      mergedNotes = mergedNotes ? `${mergedNotes}\n${line}` : line;
    }
    const { error } = await supabase.from("rentals").update({
      end_date: newEnd,
      amount_paid: Number(rental.amount_paid || 0) + (Number(extra) || 0),
      payment_source: payment,
      notes: mergedNotes || null,
    }).eq("id", rental.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Продлено"); onDone();
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Продление аренды</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2"><Label>На сколько дней</Label><Input type="number" value={days} onChange={(e) => setDays(e.target.value)} /></div>
          <div className="space-y-2"><Label>Доплата, ₽</Label><Input type="number" value={extra} onChange={(e) => setExtra(e.target.value)} /></div>
          <div className="space-y-2">
            <Label>Способ оплаты</Label>
            <Select value={payment} onValueChange={setPayment}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{PAYMENT_SOURCES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2"><Label>Заметка</Label><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Причина продления..." /></div>
          <Button className="w-full" onClick={submit} disabled={busy}>{busy ? "..." : "Сохранить"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function QuickReturnDialog({ rental, onClose, onDone }: { rental: any; onClose: () => void; onDone: () => void }) {
  const [returned, setReturned] = useState("0");
  const [damage, setDamage] = useState("0");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (rental) setReturned(String(rental.deposit ?? 0)); }, [rental]);
  if (!rental) return null;
  const submit = async () => {
    setBusy(true);
    const { error } = await supabase.from("rentals").update({
      status: "returned", returned_at: new Date().toISOString(),
      deposit_returned: Number(returned) || 0,
      damage_charge: Number(damage) || 0,
    }).eq("id", rental.id);
    await supabase.from("bikes").update({ status: "available" }).eq("id", rental.bike_id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Возвращено"); onDone();
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Завершение аренды</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2"><Label>Возврат залога, ₽ (из {fmtMoney(rental.deposit)})</Label><Input type="number" value={returned} onChange={(e) => setReturned(e.target.value)} /></div>
          <div className="space-y-2"><Label>Удержано за ущерб, ₽</Label><Input type="number" value={damage} onChange={(e) => setDamage(e.target.value)} /></div>
          <Button className="w-full" onClick={submit} disabled={busy}>{busy ? "..." : "Завершить"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
