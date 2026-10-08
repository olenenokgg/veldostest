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
import { RentalDetailsDialog } from "@/routes/rentals";
import { toast } from "sonner";

const PAYMENT_SOURCES = [
  { value: "yandex_pro", label: "Яндекс.Про" },
  { value: "qr", label: "QR" },
  { value: "card", label: "Банковская карта" },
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
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const { data: detailsRental } = useQuery({
    queryKey: ["dashboard-rental-details", detailsId],
    enabled: !!detailsId,
    queryFn: async () => {
      const { data } = await supabase
        .from("rentals")
        .select("*, bike:bikes(*), customer:customers(*)")
        .eq("id", detailsId!)
        .maybeSingle();
      return data;
    },
  });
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
      const [rentals30q, sales30q, repairs30q, activeRentalsQ, lowStockQ, upcomingQ] = await Promise.all([
        supabase.from("rentals")
          .select("amount_paid,deposit_returned,damage_charge,other_charge,payment_source,created_at,bike:bikes(location_id)")
          .gte("created_at", start30),
        supabase.from("product_sales")
          .select("total,quantity,unit_price,created_at,product:products(location_id,cost)")
          .gte("created_at", start30),
        supabase.from("repairs")
          .select("parts_cost,labor_cost,master_id,parts_qty,discount,total_override,payment_source,location_id,completed_at,product:products(cost),bike:bikes(location_id),parts:repair_parts(qty,unit_cost)")
          .in("status", ["completed", "paid_out"]).gte("completed_at", start30),
        supabase.from("rentals")
          .select("id,bike:bikes(location_id)").eq("status", "active"),
        supabase.from("products").select("id,name,stock,location_id").lt("stock", 5).order("stock"),
        supabase.from("rentals")
          .select("id,bike_id,end_date,period,deposit,amount_paid,notes,payment_source,bike:bikes(model,serial_number,location_id),customer:customers(full_name,phone)")
          .eq("status", "active").lte("end_date", new Date(now.getTime() + 24 * 3600_000).toISOString()).order("end_date").limit(1000),
      ]);

      const rentals = (rentals30q.data ?? []).filter((r: any) => inScope(r.bike?.location_id));
      const sales = (sales30q.data ?? []).filter((s: any) => inScope(s.product?.location_id));
      const repairs = (repairs30q.data ?? []).filter((r: any) => inScope(r.location_id ?? r.bike?.location_id));
      const activeRentals = (activeRentalsQ.data ?? []).filter((r: any) => inScope(r.bike?.location_id));
      const lowStock = (lowStockQ.data ?? []).filter((p: any) => inScope(p.location_id));
      const upcoming = (upcomingQ.data ?? []).filter((r: any) => inScope(r.bike?.location_id));

      const sumBy = (rows: any[], key: string, since?: string) =>
        rows.filter((r) => !since || r.created_at >= since).reduce((s, r) => s + Number(r[key] ?? 0), 0);

      const rentalsToday = sumBy(rentals, "amount_paid", startToday);
      const rentals7 = sumBy(rentals, "amount_paid", start7);
      const rentals30 = sumBy(rentals, "amount_paid");
      const damages30 = rentals.reduce((s, r) => s + Number(r.damage_charge ?? 0), 0);
      const other30 = rentals.reduce((s, r) => s + Number(r.other_charge ?? 0), 0);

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
      const repairTotal = (r: any) => {
        if (r.total_override != null) return Number(r.total_override);
        const sub = Number(r.parts_cost || 0) + Number(r.labor_cost || 0);
        return Math.max(0, sub * (1 - Number(r.discount || 0) / 100));
      };
      const repairPartsCost = (r: any) => {
        const parts = Array.isArray(r.parts) ? r.parts : [];
        if (parts.length) return parts.reduce((a: number, p: any) => a + Number(p.qty || 0) * Number(p.unit_cost || 0), 0);
        return Number(r.product?.cost || 0) * Number(r.parts_qty || 0);
      };
      const repairsRevenue = repairs.reduce((s, r: any) => s + repairTotal(r), 0);
      const repairsProfitRaw = repairs.reduce((s, r: any) => {
        const master = Number(r.labor_cost || 0) * (percentMap[r.master_id] ?? 0) / 100;
        return s + repairTotal(r) - repairPartsCost(r) - master;
      }, 0);

      // Комиссии: Яндекс.Про — 5%, QR — 0.8%
      const commissionAmount = (src: string | null | undefined, amount: number) => {
        if (src === "yandex_pro") return amount * 0.05;
        if (src === "qr") return amount * 0.008;
        if (src === "card") return amount * 0.023;
        return 0;
      };
      const rentalsCommission = rentals.reduce(
        (s: number, r: any) => s + commissionAmount(r.payment_source, Number(r.amount_paid ?? 0)), 0,
      );
      const repairsCommission = repairs.reduce(
        (s: number, r: any) => s + commissionAmount(r.payment_source, repairTotal(r)), 0,
      );
      const rentalsNet30 = rentals30 - rentalsCommission;
      const repairsProfit = repairsProfitRaw - repairsCommission;

      const turnover30 = rentals30 + sales30 + repairsRevenue + damages30 + other30;
      const totalProfit30 = rentalsNet30 + damages30 + other30 + salesProfit + repairsProfit;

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
                              <button
                                type="button"
                                onClick={() => setDetailsId(r.id)}
                                className="font-medium text-left hover:underline hover:text-primary transition-colors"
                              >
                                {r.customer?.full_name ?? "—"}
                              </button>
                              <div className="text-xs text-muted-foreground">
                                {r.bike?.model}{r.bike?.serial_number ? ` № ${r.bike.serial_number}` : ""} · {periodLabel(r.period)} · {r.customer?.phone ?? ""}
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
      {detailsId && detailsRental && (
        <RentalDetailsDialog rental={detailsRental} onClose={() => setDetailsId(null)} />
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
    if (!error) {
      await (supabase.from("rental_extensions") as any).insert({
        rental_id: rental.id, location_id: rental.bike?.location_id ?? null,
        days: Number(days) || 0, amount: Number(extra) || 0, payment_source: payment,
      });
    }
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(`Продлено на ${days} дн.`);
    onDone();
  };

  return (
    <Dialog open={!!rental} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Продление аренды</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="text-sm text-muted-foreground">Текущий возврат до: {fmtDateTime(rental.end_date)}</div>
          <div className="space-y-2"><Label>Количество дней</Label><Input type="number" min="1" value={days} onChange={(e) => setDays(e.target.value)} /></div>
          <div className="space-y-2"><Label>Доплата, ₽</Label><Input type="number" step="0.01" value={extra} onChange={(e) => setExtra(e.target.value)} /></div>
          <div className="space-y-2">
            <Label>Способ оплаты</Label>
            <Select value={payment} onValueChange={setPayment}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {PAYMENT_SOURCES.map((p) => (
                  <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2"><Label>Заметка к продлению</Label><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Например: бесплатный день, причина продления…" /></div>
          <Button onClick={submit} disabled={busy} className="w-full">{busy ? "..." : "Продлить"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function QuickReturnDialog({ rental, onClose, onDone }: { rental: any; onClose: () => void; onDone: () => void }) {
  const [depositReturned, setDepositReturned] = useState("");
  const [damage, setDamage] = useState("0");
  const [damagePayment, setDamagePayment] = useState<string>("cash");
  const [otherCharge, setOtherCharge] = useState("0");
  const [sendToRepair, setSendToRepair] = useState(false);
  const [repairNote, setRepairNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (rental) { setDepositReturned(String(rental.deposit ?? 0)); setDamage("0"); setDamagePayment("cash"); setOtherCharge("0"); setSendToRepair(false); setRepairNote(""); }
  }, [rental]);
  if (!rental) return null;


  const submit = async () => {
    setBusy(true);
    const returnedAt = new Date();
    const depositRetNum = Number(depositReturned) || 0;
    const damageNum = Number(damage) || 0;
    const otherNum = Number(otherCharge) || 0;
    try {
      const { data: full } = await supabase
        .from("rentals")
        .select("*, bike:bikes(*), customer:customers(*)")
        .eq("id", rental.id).maybeSingle();
      if (full) {
        const battIds: string[] = Array.isArray((full as any).battery_ids) ? (full as any).battery_ids : [];
        let battNumbers: string[] = [];
        if (battIds.length) {
          const { data: batts } = await supabase.from("batteries").select("id,number").in("id", battIds);
          battNumbers = (batts ?? []).map((b: any) => b.number).filter(Boolean);
        }
        const ov = ((full as any).document_overrides ?? {}) as any;
        const { buildReturnActPdfBlob } = await import("@/lib/contract-pdf");
        const startDate = (full as any).start_date ? new Date((full as any).start_date) : new Date((full as any).created_at);
        const endDate = (full as any).end_date ? new Date((full as any).end_date) : returnedAt;
        const periodDays = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / 86400_000));
        const contractData = {
          contractNumber: (full as any).contract_number || "—",
          date: startDate,
          city: "Москва",
          customer: {
            full_name: full.customer?.full_name || "—",
            birth_date: full.customer?.birth_date ?? null,
            passport_type: full.customer?.passport_type ?? "Паспорт РФ",
            passport_series_number: full.customer?.passport_series_number ?? null,
            passport_issued_by: full.customer?.passport_issued_by ?? null,
            passport_issued_date: full.customer?.passport_issued_date ?? null,
            registration_address: full.customer?.registration_address ?? null,
            actual_address: full.customer?.actual_address ?? null,
            phone: full.customer?.phone ?? null,
            additional_phone: full.customer?.additional_phone ?? null,
            additional_phone_owner: (full.customer as any)?.additional_phone_owner ?? null,
          },
          bike: {
            model: full.bike?.model || "—",
            serial_number: full.bike?.serial_number ?? null,
            frame_number: full.bike?.frame_number ?? null,
            motor_number: full.bike?.motor_number ?? null,
            color: full.bike?.color ?? null,
            estimated_value: full.bike?.estimated_value ?? null,
            battery_count: ov.bikeBatteryCount ?? battNumbers.length ?? 0,
            battery_type: ov.bikeBatteryType ?? "60V21Ah",
            battery_numbers: ov.bikeBatteryNumbers ?? battNumbers,
          },
          periodDays, startDate, endDate,
          amount: Number((full as any).amount_paid ?? 0),
          deposit: Number((full as any).deposit ?? 0),
        };
        const actBlob = await buildReturnActPdfBlob(contractData, {
          returnDate: returnedAt,
          depositReturned: depositRetNum,
          damageCharge: damageNum,
          otherCharge: otherNum,
          notes: (full as any).notes ?? null,
        }, ov);
        const stamp = Date.now();
        const safeNumber = String(contractData.contractNumber).replace(/[^a-zA-Zа-яА-Я0-9_-]/g, "_");
        const actPath = `rentals/${rental.id}/return-act-${stamp}.pdf`;
        const up = await supabase.storage.from("rental-docs").upload(actPath, actBlob, { contentType: "application/pdf", upsert: true });
        if (!up.error) {
          const docs = Array.isArray((full as any).documents) ? (full as any).documents : [];
          const filtered = docs.filter((d: any) => !/\/return-act-\d+\.pdf$/.test(d.path));
          const nextDocs = [...filtered, { name: `Акт_возврата_${safeNumber}.pdf`, path: actPath }];
          await supabase.from("rentals").update({ documents: nextDocs as any }).eq("id", rental.id);
        }
      }
    } catch (err) {
      console.error("return act pdf failed", err);
    }
    const { error } = await supabase.from("rentals").update({
      status: "returned",
      returned_at: returnedAt.toISOString(),
      archived: true,
      deposit_returned: depositRetNum,
      damage_charge: damageNum,
      damage_payment_source: damageNum > 0 ? damagePayment : null,
      other_charge: otherNum,
    }).eq("id", rental.id);
    if (error) { setBusy(false); return toast.error(error.message); }
    if (sendToRepair) {
      await supabase.from("bikes").update({ status: "maintenance", repair_note: repairNote.trim() || "Требуется ремонт" }).eq("id", rental.bike_id);
    } else {
      await supabase.from("bikes").update({ status: "available" }).eq("id", rental.bike_id);
    }

    {
      const { data: rr } = await supabase.from("rentals").select("battery_ids").eq("id", rental.id).maybeSingle();
      const battIds: string[] = Array.isArray((rr as any)?.battery_ids) ? (rr as any).battery_ids : [];
      if (battIds.length) {
        await (supabase as any).from("batteries").update({ status: "available" }).in("id", battIds);
      }
    }
    setBusy(false);
    toast.success("Возврат оформлен, акт сохранён в документы");
    onDone();
  };


  return (
    <Dialog open={!!rental} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Оформить возврат</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="text-sm text-muted-foreground">Залог по договору: <b>{fmtMoney(rental.deposit)}</b></div>
          <div className="space-y-2"><Label>Сколько возвращаем клиенту, ₽</Label><Input type="number" step="0.01" value={depositReturned} onChange={(e) => setDepositReturned(e.target.value)} /></div>
          <div className="space-y-2"><Label>Удержание за поломки, ₽</Label><Input type="number" step="0.01" value={damage} onChange={(e) => setDamage(e.target.value)} /></div>
          {(Number(damage) || 0) > 0 && (
            <div className="space-y-2">
              <Label>Способ оплаты штрафа</Label>
              <Select value={damagePayment} onValueChange={setDamagePayment}>
                <SelectTrigger><SelectValue placeholder="Выберите" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Наличные</SelectItem>
                  <SelectItem value="qr">QR</SelectItem>
                  <SelectItem value="card">Банковская карта</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-2"><Label>Прочие расходы, ₽ (если залога не хватило)</Label><Input type="number" step="0.01" value={otherCharge} onChange={(e) => setOtherCharge(e.target.value)} /></div>
          <div className="rounded-md border p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input type="checkbox" checked={sendToRepair} onChange={(e) => setSendToRepair(e.target.checked)} />
              Отправить велосипед в ремонт
            </label>
            <p className="text-xs text-muted-foreground">
              {sendToRepair ? "Велосипед пойдёт в очередь ремонта, заявка создастся автоматически." : "Иначе велосипед сразу станет доступен к сдаче."}
            </p>
            {sendToRepair && (
              <Textarea
                value={repairNote}
                onChange={(e) => setRepairNote(e.target.value)}
                rows={2}
                placeholder="Что нужно сделать (например: заменить тормозные колодки)"
              />
            )}
          </div>
          <Button onClick={submit} disabled={busy} className="w-full">{busy ? "..." : "Подтвердить возврат"}</Button>

        </div>
      </DialogContent>
    </Dialog>
  );
}
