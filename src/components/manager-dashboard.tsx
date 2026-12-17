import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtMoney } from "@/lib/format";
import { computeShiftMulti, extensionNote, fetchShiftDetails, moscowDayStart, payLabel, type ShiftDetailRow } from "@/lib/shift-report";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import {
  AlarmClock, Bell, CalendarClock, CalendarDays, ClipboardCheck, KeyRound, ListChecks,
  Package, Receipt, Repeat, RotateCcw, Search, Trash2, Wrench,
} from "lucide-react";

const sb = supabase as any;
const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (k: string) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const dayRange = (k: string) => {
  const from = new Date(`${k}T00:00:00+03:00`);
  const to = new Date(from.getTime() + 86400_000);
  return { fromIso: from.toISOString(), toIso: (to.getTime() > Date.now() ? new Date() : to).toISOString() };
};
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" });
const fmtDue = (iso: string) => new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" });
const bikeLabel = (b: any) => (b ? `${b.model ?? ""}${b.serial_number ? `-${b.serial_number}` : ""}`.trim() : "—");
const dayTitle = (k: string) => {
  const s = fromKey(k).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

type JournalItem = {
  id: string; time: string; kind: string; title: string; sub?: string; amount?: number;
  onClick?: () => void; icon: any;
};

export function ManagerDashboard({
  scopeIds, scopeLabel, onOpenRental, onExtend, onReturn,
}: {
  scopeIds: string[];
  scopeLabel: string;
  onOpenRental: (id: string) => void;
  onExtend: (r: any) => void;
  onReturn: (r: any) => void;
}) {
  const qc = useQueryClient();
  const todayKey = moscowDayStart().date;
  const [day, setDay] = useState(todayKey);
  const [calOpen, setCalOpen] = useState(false);
  const [noteDay, setNoteDay] = useState<string | null>(null);
  const [repairOpen, setRepairOpen] = useState<any | null>(null);
  const [extOpen, setExtOpen] = useState<any | null>(null);
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [journalQuery, setJournalQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<string>("all");
  const { isOwner, isBoss, isManager } = useAuth();
  const canEdit = isOwner || isBoss || isManager;
  const [editOp, setEditOp] = useState<{ type: "sale" | "expense" | "ext"; row: any } | null>(null);
  const isToday = day === todayKey;
  const scopeKey = scopeIds.join(",");
  const primaryLoc = scopeIds.length === 1 ? scopeIds[0] : null;

  // ---- Заметки календаря
  const { data: notes } = useQuery({
    queryKey: ["calendar-notes", scopeKey],
    enabled: scopeIds.length > 0,
    queryFn: async () => {
      const { data } = await sb.from("calendar_notes").select("*")
        .or(`location_id.is.null,location_id.in.(${scopeIds.join(",")})`)
        .order("created_at");
      return (data ?? []) as any[];
    },
  });
  const notesByDay = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const n of notes ?? []) m.set(n.note_date, [...(m.get(n.note_date) ?? []), n]);
    return m;
  }, [notes]);
  const todayNotes = (notesByDay.get(todayKey) ?? []).filter((n) => !n.done);
  const notified = useRef(false);
  useEffect(() => {
    if (notified.current || !notes) return;
    notified.current = true;
    if (todayNotes.length) toast.info(`Напоминания на сегодня: ${todayNotes.length}`, { description: todayNotes.map((n) => n.text).join(" · "), duration: 10000 });
  }, [notes]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Цифры дня
  const { data: stats } = useQuery({
    queryKey: ["mgr-day-stats", scopeKey, day],
    enabled: scopeIds.length > 0,
    refetchInterval: isToday ? 60_000 : false,
    queryFn: async () => {
      const { fromIso, toIso } = dayRange(day);
      const [shift, swaps] = await Promise.all([
        computeShiftMulti(scopeIds, fromIso, toIso),
        sb.from("bike_swaps").select("id", { count: "exact", head: true }).in("location_id", scopeIds).gte("created_at", fromIso).lte("created_at", toIso),
      ]);
      return { shift, swaps: swaps.count ?? 0 };
    },
  });

  // ---- Журнал действий
  const { data: journal } = useQuery({
    queryKey: ["mgr-journal", scopeKey, day],
    enabled: scopeIds.length > 0,
    refetchInterval: isToday ? 60_000 : false,
    queryFn: async () => {
      const { fromIso, toIso } = dayRange(day);
      const [rq, rpq, sq, swq, eq, rbq, exq] = await Promise.all([
        sb.from("rentals").select("id,created_at,amount_paid,payment_source,payment_splits,contract_number,notes,bike:bikes!inner(model,serial_number,location_id),customer:customers(full_name)")
          .in("bike.location_id", scopeIds).gte("created_at", fromIso).lte("created_at", toIso),
        sb.from("repairs").select("*, customer:customers(full_name,phone), bike:bikes(model,serial_number)")
          .in("location_id", scopeIds).gte("created_at", fromIso).lte("created_at", toIso),
        sb.from("product_sales").select("id,created_at,quantity,unit_price,product_id,total,payment_source,payment_splits,product:products!inner(name,location_id)")
          .in("product.location_id", scopeIds).gte("created_at", fromIso).lte("created_at", toIso),
        sb.from("bike_swaps").select("id,created_at,rental_id,from_bike_id,to_bike_id")
          .in("location_id", scopeIds).gte("created_at", fromIso).lte("created_at", toIso),
        sb.from("rental_extensions").select("id,created_at,rental_id,days,amount,payment_source,payment_splits,created_by")
          .in("location_id", scopeIds).gte("created_at", fromIso).lte("created_at", toIso),
        sb.from("rentals").select("id,returned_at,contract_number,damage_charge,other_charge,damage_payment_source,damage_payment_splits,deposit_returned,bike:bikes!inner(model,serial_number,location_id),customer:customers(full_name)")
          .in("bike.location_id", scopeIds).not("returned_at", "is", null).gte("returned_at", fromIso).lte("returned_at", toIso),
        sb.from("expenses").select("id,spent_at,amount,note,category,created_by")
          .in("location_id", scopeIds).gte("spent_at", fromIso).lte("spent_at", toIso),
      ]);
      const swaps = swq.data ?? [];
      const bikeIds = [...new Set(swaps.flatMap((s: any) => [s.from_bike_id, s.to_bike_id]).filter(Boolean))];
      const extRentalIds = [...new Set([...(eq.data ?? []), ...swaps].map((x: any) => x.rental_id))];
      const creatorIds = [...new Set([
        ...(exq.data ?? []).map((e: any) => e.created_by),
        ...(eq.data ?? []).map((e: any) => e.created_by),
      ].filter(Boolean))] as string[];
      const [bq, erq, pq] = await Promise.all([
        bikeIds.length ? sb.from("bikes").select("id,model,serial_number").in("id", bikeIds) : Promise.resolve({ data: [] }),
        extRentalIds.length ? sb.from("rentals").select("id,contract_number,notes,customer:customers(full_name),bike:bikes(serial_number,model)").in("id", extRentalIds) : Promise.resolve({ data: [] }),
        creatorIds.length ? sb.from("profiles").select("id,full_name").in("id", creatorIds) : Promise.resolve({ data: [] }),
      ]);
      const bikes = new Map((bq.data ?? []).map((b: any) => [b.id, b]));
      const rentals = new Map((erq.data ?? []).map((r: any) => [r.id, r]));
      const profiles = new Map((pq.data ?? []).map((p: any) => [p.id, p.full_name]));
      return { rentals: rq.data ?? [], repairs: rpq.data ?? [], sales: sq.data ?? [], swaps, ext: eq.data ?? [], returns: rbq.data ?? [], expenses: exq.data ?? [], bikes, rentalMap: rentals, profiles };
    },
  });

  const items: JournalItem[] = useMemo(() => {
    if (!journal) return [];
    const out: JournalItem[] = [];
    for (const r of journal.rentals as any[]) out.push({
      id: `r${r.id}`, time: r.created_at, kind: "Аренда", icon: KeyRound,
      title: `Аренда ${r.customer?.full_name ?? "—"} ${bikeLabel(r.bike)}`,
      sub: [r.contract_number ? `Договор №${r.contract_number}` : "", payLabel(r.payment_source, r.payment_splits), r.notes ? `Заметка: ${r.notes}` : ""].filter(Boolean).join(" · "),
      amount: Number(r.amount_paid) || 0, onClick: () => onOpenRental(r.id),
    });
    for (const r of journal.repairs as any[]) out.push({
      id: `p${r.id}`, time: r.created_at, kind: "Ремонт", icon: Wrench,
      title: `Ремонт ${r.repair_number ?? ""} ${r.customer?.full_name ?? ""}`.replace(/\s+/g, " ").trim(),
      sub: [r.bike ? bikeLabel(r.bike) : r.bike_label, r.description, r.master_note ? `Заметка: ${r.master_note}` : ""].filter(Boolean).join(" · "),
      amount: Number(r.total_override ?? Math.max(0, (Number(r.parts_cost) + Number(r.labor_cost)) * (1 - Number(r.discount || 0) / 100))) || 0,
      onClick: () => setRepairOpen(r),
    });
    for (const s of journal.sales as any[]) out.push({
      id: `s${s.id}`, time: s.created_at, kind: "Продажа", icon: Package,
      title: `Продажа: ${s.product?.name ?? "запчасть"} × ${s.quantity}`,
      sub: payLabel(s.payment_source, s.payment_splits), amount: Number(s.total) || 0,
      onClick: canEdit ? () => setEditOp({ type: "sale", row: s }) : undefined,
    });
    for (const s of journal.swaps as any[]) {
      const r: any = journal.rentalMap.get(s.rental_id);
      out.push({
        id: `w${s.id}`, time: s.created_at, kind: "Замена", icon: Repeat,
        title: `Замена велосипеда: ${bikeLabel(journal.bikes.get(s.from_bike_id))} → ${bikeLabel(journal.bikes.get(s.to_bike_id))}`,
        sub: r ? `${r.customer?.full_name ?? ""}${r.contract_number ? ` · Договор №${r.contract_number}` : ""}` : undefined,
        onClick: () => onOpenRental(s.rental_id),
      });
    }
    for (const e of journal.ext as any[]) {
      const r: any = journal.rentalMap.get(e.rental_id);
      out.push({
        id: `e${e.id}`, time: e.created_at, kind: "Продление", icon: ClipboardCheck,
        title: `Продление ${r?.customer?.full_name ?? ""} на ${e.days} дн.`,
        sub: [
          r?.contract_number ? `Договор №${r.contract_number}` : "",
          payLabel(e.payment_source, e.payment_splits),
          extensionNote(r?.notes, e.created_at, e.days) ?? undefined,
        ].filter(Boolean).join(" · "),
        amount: Number(e.amount) || 0,
        onClick: () => setExtOpen({ ...e, rental: r }),
      });
    }
    for (const r of journal.returns as any[]) {
      out.push({
        id: `rt${r.id}`, time: r.returned_at, kind: "Возврат", icon: RotateCcw,
        title: `Возврат: ${r.customer?.full_name ?? "—"} · ${bikeLabel(r.bike)}`,
        sub: [
          r.contract_number ? `Договор №${r.contract_number}` : "",
          Number(r.deposit_returned) > 0 ? `Залог возвращён: ${fmtMoney(r.deposit_returned)}` : "",
          Number(r.damage_charge) > 0 ? `Удержание: ${fmtMoney(r.damage_charge)}` : "",
          Number(r.other_charge) > 0 ? `Прочие расходы: ${fmtMoney(r.other_charge)}` : "",
          r.damage_payment_source ? payLabel(r.damage_payment_source, r.damage_payment_splits) : "",
        ].filter(Boolean).join(" · "),
        amount: Number(r.damage_charge) + Number(r.other_charge) || 0, onClick: () => onOpenRental(r.id),
      });
    }
    for (const e of journal.expenses as any[]) {
      out.push({
        id: `x${e.id}`, time: e.spent_at, kind: "Расход", icon: Receipt,
        title: e.note || e.category || "Расход",
        sub: e.created_by ? (journal.profiles.get(e.created_by) as string | undefined) ?? undefined : undefined,
        amount: Number(e.amount) || 0,
        onClick: canEdit ? () => setEditOp({ type: "expense", row: e }) : undefined,
      });
    }
    for (const n of notesByDay.get(day) ?? []) out.push({
      id: `n${n.id}`, time: n.created_at, kind: "Заметка", icon: Bell, title: `Заметка: ${n.text}`,
      onClick: () => setNoteDay(day),
    });
    return out.sort((a, b) => b.time.localeCompare(a.time));
  }, [journal, notesByDay, day, canEdit]); // eslint-disable-line react-hooks/exhaustive-deps

  const journalKinds = useMemo(() => Array.from(new Set(items.map((i) => i.kind))), [items]);
  const filteredItems = useMemo(() => {
    const q = journalQuery.trim().toLowerCase();
    return items.filter((i) =>
      (kindFilter === "all" || i.kind === kindFilter) &&
      (!q || `${i.title} ${i.sub ?? ""} ${i.amount ? fmtMoney(i.amount) : ""}`.toLowerCase().includes(q)),
    );
  }, [items, journalQuery, kindFilter]);

  // ---- Возвраты
  const { data: active } = useQuery({
    queryKey: ["mgr-active", scopeKey],
    enabled: scopeIds.length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data } = await sb.from("rentals")
        .select("id,bike_id,contract_number,end_date,period,deposit,amount_paid,notes,payment_source,payment_splits,bike:bikes!inner(location_id,serial_number,model),customer:customers(full_name,phone)")
        .eq("status", "active").in("bike.location_id", scopeIds).order("end_date");
      return (data ?? []) as any[];
    },
  });
  const tomorrowKey = toKey(new Date(fromKey(todayKey).getTime() + 86400_000));
  const endOfTomorrow = new Date(`${tomorrowKey}T00:00:00+03:00`).getTime() + 86400_000;
  const startTomorrow = endOfTomorrow - 86400_000;
  const due = (active ?? []).filter((r) => r.end_date && new Date(r.end_date).getTime() < endOfTomorrow);
  const [duePage, setDuePage] = useState(1);
  const PAGE = 15;
  const pages = Math.max(1, Math.ceil(due.length / PAGE));

  const { data: details, isLoading: detailsLoading } = useQuery({
    queryKey: ["mgr-day-details", scopeKey, day],
    enabled: !!detailKey && scopeIds.length > 0,
    queryFn: async () => { const { fromIso, toIso } = dayRange(day); return fetchShiftDetails(scopeIds, fromIso, toIso); },
  });
  type DetailRow = ShiftDetailRow & { ext?: any };
  const detailRows: DetailRow[] = (() => {
    if (!detailKey) return [];
    if (detailKey === "swaps") return items.filter((i) => i.kind === "Замена").map((i) => ({ time: fmtDue(i.time), title: i.title, sub: i.sub, amount: 0, pay: null }));
    if (detailKey === "extensions") {
      return ((journal?.ext ?? []) as any[]).map((e) => {
        const r: any = journal?.rentalMap?.get(e.rental_id);
        return {
          ext: e,
          time: fmtDue(e.created_at),
          title: r?.contract_number ? `Договор №${r.contract_number}` : "Договор —",
          sub: [r?.customer?.full_name, r?.bike ? bikeLabel(r.bike) : "", `+${e.days} дн.`, extensionNote(r?.notes, e.created_at, e.days) ?? ""].filter(Boolean).join(" · "),
          amount: Number(e.amount) || 0,
          pay: e.payment_source, splits: e.payment_splits,
        };
      });
    }
    if (!details) return [];
    if (detailKey === "sales") return [...details.partSales, ...details.bikeSales.map((r) => ({ ...r, title: `Велосипед: ${r.title}` }))];
    return (details as any)[detailKey] ?? [];
  })();
  const s = stats?.shift;
  const cards = [
    { key: "issues", label: "Выдачи", value: s ? `${s.issues.count} шт.` : "—", hint: s ? fmtMoney(s.issues.amount) : "", icon: KeyRound },
    { key: "extensions", label: "Продления", value: s ? `${s.extensions.count} шт.` : "—", hint: s ? fmtMoney(s.extensions.amount) : "", icon: ClipboardCheck },
    { key: "repairs", label: "Ремонты", value: s ? `${s.repairs.count} шт.` : "—", hint: s ? fmtMoney(s.repairs.amount) : "", icon: Wrench },
    { key: "sales", label: "Продажи", value: s ? `${s.partSales.count + s.bikeSales.count} шт.` : "—", hint: s ? fmtMoney(s.partSales.amount + s.bikeSales.amount) : "", icon: Package },
    { key: "swaps", label: "Замены велосипедов", value: stats ? `${stats.swaps} шт.` : "—", icon: Repeat },
    { key: "returns", label: "Возвраты", value: s ? `${s.returns.count} шт.` : "—", hint: s ? (s.returns.amount ? `удержания ${fmtMoney(s.returns.amount)}` : "без удержаний") : undefined, icon: RotateCcw },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{dayTitle(day)}</h1>
          <p className="text-muted-foreground mt-1">
            {scopeLabel}{!isToday && " · просмотр прошлого дня"}
          </p>
          {!isToday && <Button size="sm" variant="outline" className="mt-2" onClick={() => setDay(todayKey)}>Вернуться к сегодня</Button>}
        </div>
        <button
          type="button"
          onClick={() => setCalOpen(true)}
          className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 shadow-sm hover:bg-accent transition-colors"
        >
          <CalendarDays className="h-5 w-5 text-muted-foreground" />
          <div className="text-left">
            <div className="text-xs text-muted-foreground">Календарь</div>
            <div className="text-sm font-medium">{fromKey(todayKey).toLocaleDateString("ru-RU", { month: "long" })}</div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
            {fromKey(todayKey).getDate()}
          </span>
          {todayNotes.length > 0 && (
            <span className="rounded-full bg-destructive px-2 py-0.5 text-xs font-semibold text-destructive-foreground">{todayNotes.length}</span>
          )}
        </button>
      </div>

      {todayNotes.length > 0 && (
        <Card className="border-warning/60 bg-warning/10">
          <CardContent className="p-4 flex items-start gap-3">
            <Bell className="h-5 w-5 text-warning-foreground shrink-0 mt-0.5" />
            <div className="flex-1 space-y-1">
              <div className="text-sm font-semibold">Напоминания на сегодня</div>
              {todayNotes.map((n) => <div key={n.id} className="text-sm">• {n.text}</div>)}
            </div>
            <Button size="sm" variant="outline" onClick={() => setNoteDay(todayKey)}>Открыть</Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">{c.label}</span>
                <c.icon className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="mt-2 text-2xl font-bold">{c.value}</div>
              {c.hint && <div className="text-xs text-muted-foreground mt-1">{c.hint}</div>}
              <Button size="sm" variant="ghost" className="mt-2 h-7 px-2 -ml-2 text-xs" onClick={() => setDetailKey(c.key)}>Подробнее</Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ListChecks className="h-4 w-4" /> Журнал действий {isToday ? "за смену" : "за день"}
              <span className="ml-1 text-sm font-normal text-muted-foreground">{journal ? `${items.length}` : ""}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {!journal ? <p className="text-sm text-muted-foreground">Загрузка…</p>
              : items.length === 0 ? <p className="text-sm text-muted-foreground">Действий пока нет.</p>
              : (
                <>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={journalQuery}
                      onChange={(e) => setJournalQuery(e.target.value)}
                      placeholder="Поиск: клиент, договор, велосипед, сумма…"
                      className="pl-8 h-9"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {["all", ...journalKinds].map((k) => (
                      <Badge
                        key={k}
                        variant={kindFilter === k ? "default" : "outline"}
                        className="cursor-pointer select-none"
                        onClick={() => setKindFilter(k)}
                      >
                        {k === "all" ? "Все" : k}
                      </Badge>
                    ))}
                  </div>
                  {filteredItems.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Ничего не найдено.</p>
                  ) : (
                    <div className="max-h-[640px] overflow-y-auto">
                      {filteredItems.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          disabled={!it.onClick}
                          onClick={it.onClick}
                          className="flex w-full items-start gap-3 border-b py-2 text-left last:border-0 enabled:hover:bg-accent/50 rounded-sm px-1"
                        >
                          <span className="w-11 shrink-0 text-xs font-medium text-muted-foreground pt-0.5">{fmtTime(it.time)}</span>
                          <it.icon className="h-4 w-4 shrink-0 text-muted-foreground mt-0.5" />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-[10px] font-normal">{it.kind}</Badge>
                              <span className="text-sm font-medium break-words">{it.title}</span>
                            </span>
                            {it.sub && <span className="block text-xs text-muted-foreground break-words">{it.sub}</span>}
                          </span>
                          {!!it.amount && (
                            <span className={`shrink-0 text-sm font-medium ${it.kind === "Расход" ? "text-destructive" : ""}`}>
                              {it.kind === "Расход" ? "−" : ""}{fmtMoney(it.amount)}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlarmClock className="h-4 w-4" /> Скоро возврат
              <span className="ml-1 text-sm font-normal text-muted-foreground">
                Активных аренд: {active ? active.length : "…"}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!active ? <p className="text-sm text-muted-foreground">Загрузка…</p>
              : due.length === 0 ? <p className="text-sm text-muted-foreground">Нет возвратов на сегодня и завтра.</p>
              : (
                <>
                  {due.slice((duePage - 1) * PAGE, duePage * PAGE).map((r) => {
                    const t = new Date(r.end_date).getTime();
                    const overdue = t < Date.now();
                    const tomorrow = t >= startTomorrow;
                    const tone = overdue
                      ? "border-l-destructive bg-destructive/10"
                      : tomorrow ? "border-l-border bg-muted/50" : "border-l-orange-500 bg-orange-500/10";
                    const dateTone = overdue ? "text-destructive" : tomorrow ? "text-muted-foreground" : "text-orange-600";
                    return (
                      <div key={r.id} className={`mb-2 flex items-start justify-between gap-3 rounded-md border-l-4 px-3 py-2 ${tone}`}>
                        <div className="min-w-0">
                          <button type="button" onClick={() => onOpenRental(r.id)} className="text-sm font-medium text-left hover:underline">
                            {r.customer?.full_name ?? "—"}
                          </button>
                          <div className="text-xs text-muted-foreground">
                            Вел. №{r.bike?.serial_number ?? "—"}{r.bike?.model ? ` · ${r.bike.model}` : ""}{r.customer?.phone ? ` · ${r.customer.phone}` : ""}
                          </div>
                          <div className="text-xs text-muted-foreground">Договор №{r.contract_number ?? "—"}</div>
                          <div className={`mt-1 flex items-center gap-1.5 text-xs font-medium ${dateTone}`}>
                            <CalendarClock className="h-3.5 w-3.5" />
                            {overdue ? "Время вышло" : tomorrow ? "Завтра" : "Сегодня"}: {fmtDue(r.end_date)}
                          </div>
                          <div className="flex flex-wrap gap-2 mt-2">
                            <Button size="sm" variant="outline" onClick={() => onExtend(r)}>Продлить</Button>
                            <Button size="sm" variant="outline" onClick={() => onReturn(r)}>Завершить</Button>
                            <Button size="sm" variant="ghost" onClick={() => onOpenRental(r.id)}>Договор</Button>
                          </div>
                        </div>
                        <div className="text-xs text-muted-foreground whitespace-nowrap">{payLabel(r.payment_source, r.payment_splits)}</div>
                      </div>
                    );
                  })}
                  {pages > 1 && (
                    <div className="flex items-center justify-between pt-2">
                      <span className="text-xs text-muted-foreground">Стр. {duePage} из {pages}</span>
                      <div className="flex gap-1">
                        <Button size="sm" variant="outline" disabled={duePage <= 1} onClick={() => setDuePage(duePage - 1)}>‹</Button>
                        <Button size="sm" variant="outline" disabled={duePage >= pages} onClick={() => setDuePage(duePage + 1)}>›</Button>
                      </div>
                    </div>
                  )}
                </>
              )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!detailKey} onOpenChange={(o) => !o && setDetailKey(null)}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{cards.find((c) => c.key === detailKey)?.label} · {dayTitle(day)}</DialogTitle></DialogHeader>
          {detailKey !== "swaps" && detailKey !== "extensions" && detailsLoading ? <div className="text-sm text-muted-foreground">Загрузка…</div>
            : detailRows.length === 0 ? <div className="text-sm text-muted-foreground">Нет операций</div>
            : <div className="divide-y">{detailRows.map((r, i) => (
              <button
                key={i}
                type="button"
                disabled={!r.ext}
                onClick={() => r.ext && setExtOpen({ ...r.ext, rental: journal?.rentalMap?.get(r.ext.rental_id) })}
                className="w-full py-2 flex justify-between gap-3 text-left enabled:hover:bg-accent/50 rounded-sm"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium">{r.title}</div>
                  {r.sub && <div className="text-xs text-muted-foreground">{r.sub}</div>}
                  {r.time && <div className="text-xs text-muted-foreground">{r.time}</div>}
                </div>
                {(detailKey !== "returns" ? detailKey !== "swaps" : r.amount > 0) && (
                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold">{fmtMoney(r.amount)}</div>
                    {r.pay && <div className="text-xs text-muted-foreground">{payLabel(r.pay, r.splits)}</div>}
                  </div>
                )}
              </button>))}</div>}
        </DialogContent>
      </Dialog>

      <Dialog open={calOpen} onOpenChange={setCalOpen}>
        <DialogContent className="max-w-fit">
          <DialogHeader><DialogTitle>Календарь</DialogTitle></DialogHeader>
          <Calendar
            mode="single"
            selected={fromKey(day)}
            onSelect={(d) => { if (!d) return; setCalOpen(false); setNoteDay(toKey(d)); }}
            modifiers={{ hasNote: [...notesByDay.keys()].map(fromKey) }}
            modifiersClassNames={{ hasNote: "underline decoration-2 decoration-primary font-bold" }}
            className="p-3 pointer-events-auto"
          />
          <p className="text-xs text-muted-foreground max-w-xs">Выберите день: можно оставить заметку-напоминание или открыть дашборд за этот день. Подчёркнуты дни с заметками.</p>
        </DialogContent>
      </Dialog>

      {noteDay && (
        <NotesDialog
          dayKey={noteDay}
          notes={notesByDay.get(noteDay) ?? []}
          locationId={primaryLoc}
          canOpenDay={noteDay <= todayKey}
          onOpenDay={() => { setDay(noteDay); setNoteDay(null); }}
          onClose={() => setNoteDay(null)}
          onChanged={() => qc.invalidateQueries({ queryKey: ["calendar-notes"] })}
        />
      )}

      {repairOpen && (
        <Dialog open onOpenChange={(o) => !o && setRepairOpen(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>Ремонт {repairOpen.repair_number ?? ""}</DialogTitle></DialogHeader>
            <div className="space-y-2 text-sm">
              <Line k="Клиент" v={repairOpen.customer?.full_name} />
              <Line k="Телефон" v={repairOpen.customer?.phone ?? repairOpen.customer_phone} />
              <Line k="Велосипед" v={repairOpen.bike ? bikeLabel(repairOpen.bike) : repairOpen.bike_label} />
              <Line k="Что сделать" v={repairOpen.description} />
              <Line k="Заметка мастера" v={repairOpen.master_note} />
              <Line k="Статус" v={repairOpen.status === "in_progress" ? "В работе" : repairOpen.status === "completed" ? "Готов" : "Оплачено, выдано"} />
              <Line k="Сумма" v={fmtMoney(repairOpen.total_override ?? Math.max(0, (Number(repairOpen.parts_cost) + Number(repairOpen.labor_cost)) * (1 - Number(repairOpen.discount || 0) / 100)))} />
              <Line k="Оплата" v={repairOpen.payment_source ? payLabel(repairOpen.payment_source, repairOpen.payment_splits) : null} />
              <Line k="Создан" v={fmtDue(repairOpen.created_at)} />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {editOp && (
        <EditOpDialog op={editOp} onClose={() => setEditOp(null)} onDone={() => {
          setEditOp(null);
          for (const k of ["mgr-journal", "mgr-day-stats", "rentals", "products", "shift"]) qc.invalidateQueries({ queryKey: [k] });
        }} />
      )}

      {extOpen && (
        <Dialog open onOpenChange={(o) => !o && setExtOpen(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader><DialogTitle>Продление {extOpen.rental?.contract_number ? `· договор №${extOpen.rental.contract_number}` : ""}</DialogTitle></DialogHeader>
            <div className="space-y-2 text-sm">
              <Line k="Клиент" v={extOpen.rental?.customer?.full_name} />
              <Line k="Велосипед" v={extOpen.rental?.bike ? bikeLabel(extOpen.rental.bike) : null} />
              <Line k="Дней" v={extOpen.days} />
              <Line k="Доплата" v={Number(extOpen.amount) > 0 ? fmtMoney(extOpen.amount) : "Без доплаты (бесплатные дни)"} />
              <Line k="Оплата" v={Number(extOpen.amount) > 0 ? payLabel(extOpen.payment_source, extOpen.payment_splits) : null} />
              <Line k="Кто продлил" v={journal?.profiles?.get(extOpen.created_by) as string | undefined} />
              <Line k="Время" v={fmtDue(extOpen.created_at)} />
              <Line k="Заметка" v={extensionNote(extOpen.rental?.notes, extOpen.created_at, extOpen.days)} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => { const rid = extOpen.rental_id; setExtOpen(null); onOpenRental(rid); }}>Открыть договор</Button>
              {canEdit && <Button variant="outline" onClick={() => { setEditOp({ type: "ext", row: extOpen }); setExtOpen(null); }}>Изменить / отменить</Button>}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function Line({ k, v }: { k: string; v: any }) {
  if (v == null || v === "") return null;
  return <div className="flex justify-between gap-4 border-b pb-1"><span className="text-muted-foreground">{k}</span><span className="text-right break-words">{v}</span></div>;
}

function NotesDialog({ dayKey, notes, locationId, canOpenDay, onOpenDay, onClose, onChanged }: {
  dayKey: string; notes: any[]; locationId: string | null; canOpenDay: boolean;
  onOpenDay: () => void; onClose: () => void; onChanged: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!text.trim()) return;
    setBusy(true);
    const { error } = await sb.from("calendar_notes").insert({ note_date: dayKey, text: text.trim(), location_id: locationId });
    setBusy(false);
    if (error) return toast.error(error.message);
    setText(""); onChanged(); toast.success("Заметка сохранена");
  };
  const toggle = async (n: any) => { await sb.from("calendar_notes").update({ done: !n.done }).eq("id", n.id); onChanged(); };
  const del = async (n: any) => { await sb.from("calendar_notes").delete().eq("id", n.id); onChanged(); };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{dayTitle(dayKey)}</DialogTitle></DialogHeader>
        {canOpenDay && <Button variant="outline" onClick={onOpenDay}>Открыть дашборд за этот день</Button>}
        <div className="space-y-2">
          <div className="text-sm font-medium">Заметки</div>
          {notes.length === 0 && <p className="text-sm text-muted-foreground">Заметок нет.</p>}
          {notes.map((n) => (
            <div key={n.id} className="flex items-start gap-2 border-b pb-2">
              <input type="checkbox" className="mt-1" checked={n.done} onChange={() => toggle(n)} />
              <span className={`flex-1 text-sm ${n.done ? "line-through text-muted-foreground" : ""}`}>{n.text}</span>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => del(n)}><Trash2 className="h-3.5 w-3.5" /></Button>
            </div>
          ))}
          <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Например: клиент просил оставить велосипед" />
          <Button onClick={add} disabled={busy || !text.trim()} className="w-full">Добавить заметку</Button>
          <p className="text-xs text-muted-foreground">В этот день на главной появится напоминание.</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EditOpDialog({ op, onClose, onDone }: { op: { type: "sale" | "expense" | "ext"; row: any }; onClose: () => void; onDone: () => void }) {
  const r = op.row;
  const [qty, setQty] = useState(String(r.quantity ?? 1));
  const [price, setPrice] = useState(String(r.unit_price ?? (Number(r.total) / Math.max(1, Number(r.quantity)))));
  const [amount, setAmount] = useState(String(r.amount ?? 0));
  const [note, setNote] = useState(r.note ?? "");
  const [days, setDays] = useState(String(r.days ?? 1));
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res?.error) throw res.error;
      toast.success(msg); onDone();
    } catch (e: any) { toast.error(e?.message ?? "Не удалось сохранить"); }
    finally { setBusy(false); }
  };
  const shiftRentalEnd = async (deltaDays: number) => {
    const { data: rent, error } = await sb.from("rentals").select("end_date").eq("id", r.rental_id).single();
    if (error) return { error };
    const end = new Date(new Date(rent.end_date).getTime() + deltaDays * 86400_000).toISOString();
    return sb.from("rentals").update({ end_date: end }).eq("id", r.rental_id);
  };
  const save = () => {
    if (op.type === "sale") {
      const q = Math.max(1, Math.floor(Number(qty) || 0)); const p = Number(price) || 0;
      const total = q * p;
      const splits = Array.isArray(r.payment_splits) && r.payment_source === "mixed" && r.payment_splits.length ? r.payment_splits : null;
      if (splits) {
        const sum = splits.reduce((a: number, x: any) => a + Number(x.amount || 0), 0);
        if (Math.round(sum) !== Math.round(total)) { toast.error("Оплата смешанная — сумма частей не совпадёт. Удалите продажу и оформите заново."); return; }
      }
      return run(() => sb.from("product_sales").update({ quantity: q, unit_price: p, total }).eq("id", r.id), "Продажа изменена, остаток пересчитан");
    }
    if (op.type === "expense")
      return run(() => sb.from("expenses").update({ amount: Number(amount) || 0, note: note || null }).eq("id", r.id), "Расход изменён");
    const d = Math.max(1, Math.floor(Number(days) || 0));
    return run(async () => {
      const u = await sb.from("rental_extensions").update({ days: d, amount: Number(amount) || 0 }).eq("id", r.id);
      if (u.error) return u;
      return shiftRentalEnd(d - Number(r.days));
    }, "Продление изменено");
  };
  const del = () => {
    if (!confirm("Отменить (удалить) эту операцию?")) return;
    if (op.type === "sale") return run(() => sb.from("product_sales").delete().eq("id", r.id), "Продажа отменена, товар возвращён на склад");
    if (op.type === "expense") return run(() => sb.from("expenses").delete().eq("id", r.id), "Расход удалён");
    return run(async () => {
      const x = await sb.from("rental_extensions").delete().eq("id", r.id);
      if (x.error) return x;
      return shiftRentalEnd(-Number(r.days));
    }, "Продление отменено, дата возврата сдвинута назад");
  };
  const title = op.type === "sale" ? `Продажа: ${r.product?.name ?? ""}` : op.type === "expense" ? "Расход" : "Продление";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          {op.type === "sale" && (<>
            <label className="block">Количество<Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} /></label>
            <label className="block">Цена за шт.<Input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} /></label>
            <div className="text-muted-foreground">Итого: {fmtMoney((Number(qty) || 0) * (Number(price) || 0))}</div>
          </>)}
          {op.type === "expense" && (<>
            <label className="block">Сумма<Input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
            <label className="block">Комментарий<Input value={note} onChange={(e) => setNote(e.target.value)} /></label>
          </>)}
          {op.type === "ext" && (<>
            <label className="block">Дней<Input type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} /></label>
            <label className="block">Доплата<Input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          </>)}
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="destructive" disabled={busy} onClick={del}><Trash2 className="h-4 w-4 mr-1" />Отменить операцию</Button>
          <Button disabled={busy} onClick={save}>Сохранить</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
