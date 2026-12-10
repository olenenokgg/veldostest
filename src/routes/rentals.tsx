import { PaymentPicker } from "@/components/payment-picker";
import { rentalBikeFields } from "@/lib/rental-bike";
import { rentalBatteryCount } from "@/lib/rental-batteries";
import { RENTAL_BLOCKING_REPAIR_STATUS, repairBlocksRental } from "@/lib/rental-availability";
import { parseRentalPrice, rentalPrice } from "@/lib/rental-price";
import { MIXED_PAYMENT, cleanSplits, paymentFields, paymentLabelOf, splitError, type PaymentSplit } from "@/lib/finance";
import type { BikeBrand } from "@/lib/contract-pdf";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { fmtMoney, fmtDateTime, periodLabel, periodDays, maskPhone, normalizePhone } from "@/lib/format";
import { Plus, Check, Trash2, Clock, FileText, Search, X, Filter } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { DocsUpload, type DocItem } from "@/components/docs-upload";
import { useLocationCtx } from "@/lib/location-context";
import { HistoryDialog } from "./customers";
// PDF helpers loaded lazily to avoid SSR issues

export const Route = createFileRoute("/rentals")({
  head: () => ({ meta: [
    { title: "Аренды — Veldos" },
    { name: "description", content: "Договоры, выдача и возврат велосипедов Veldos." },
    { property: "og:title", content: "Аренды — Veldos" },
    { property: "og:description", content: "Договоры, выдача и возврат велосипедов Veldos." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppShell><RentalsPage /></AppShell>,
});

const PAYMENT_SOURCES = [
  { value: "yandex_pro", label: "Яндекс.Про (−5%)" },
  { value: "qr", label: "QR (−0.8%)" },
  { value: "card", label: "Банковская карта (−2.3%)" },
  { value: "cash", label: "Наличные" },
];

// Helper to format a Date for <input type="datetime-local"> (local TZ, no seconds)
const toLocalInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const sourceLabel = (s?: string | null, splits?: unknown) => (s === MIXED_PAYMENT || cleanSplits(splits).length > 1) ? paymentLabelOf(s, splits) : (PAYMENT_SOURCES.find((x) => x.value === s)?.label ?? "—");

// Продления пишутся в заметки записями "[Продление ...]". В списке они не показываются —
// только в карточке аренды. Возвращаем заметки клиента без записей продлений.
const clientNotes = (notes?: string | null) => {
  if (!notes) return null;
  const kept = notes
    // запись продления: скобки (могут занимать несколько строк) и текст до конца строки
    .replace(/^\s*\[Продление[^\]]*\][^\n]*/gm, " ")
    // leftover-строки продления без закрывающей скобки
    .replace(/^\s*\[?\s*Продление\s+\d[^\n]*/gm, " ")
    .split("\n")
    .map((l) => l.replace(/[ \t]{2,}/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return kept || null;
};

function RentalsPage() {
  const qc = useQueryClient();
  const { isOwner } = useAuth();
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"all" | "active" | "pending" | "archive">("active");
  const [sortKey, setSortKey] = useState<string>("default");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [statusFilter, setStatusFilter] = useState<string>("any");
  const [payFilter, setPayFilter] = useState<string>("any");
  const [filterOpen, setFilterOpen] = useState(false);
  const [issuing, setIssuing] = useState<any | null>(null);
  const [issuePay, setIssuePay] = useState("cash");
  const [issueSplits, setIssueSplits] = useState<PaymentSplit[]>([]);
  const [returning, setReturning] = useState<any | null>(null);
  const [extending, setExtending] = useState<any | null>(null);
  const [viewing, setViewing] = useState<any | null>(null);
  const [viewingCustomer, setViewingCustomer] = useState<any | null>(null);
  const [viewingBikeId, setViewingBikeId] = useState<string | null>(null);
  const [searchQ, setSearchQ] = useState("");

  const { data: rentals } = useQuery({
    queryKey: ["rentals", locationId ?? cityId, cityLocationIds.join(",")],
    queryFn: async () => {
      let q = supabase
        .from("rentals")
        .select("*, bike:bikes!inner(model,serial_number,location_id), customer:customers(full_name,phone,additional_phone,additional_phone_owner)")
        .order("created_at", { ascending: false });
      if (locationId) {
        q = q.eq("bike.location_id", locationId);
      } else if (cityLocationIds.length > 0) {
        q = q.in("bike.location_id", cityLocationIds);
      } else {
        return [];
      }
      const { data, error } = await q;
      if (error) throw error;
      const rows: any[] = data ?? [];
      const allIds = Array.from(new Set(rows.flatMap((r: any) => Array.isArray(r.battery_ids) ? r.battery_ids : [])));
      if (allIds.length) {
        const { data: batts } = await (supabase as any).from("batteries").select("id,number,type").in("id", allIds);
        const m = new Map((batts ?? []).map((b: any) => [b.id, b]));
        rows.forEach((r: any) => { r.batteries = (r.battery_ids ?? []).map((id: string) => m.get(id)).filter(Boolean); });
      }
      return rows;
    },
  });

  useEffect(() => {
    if (!viewing?.id || !rentals) return;
    const updated = rentals.find((row) => row.id === viewing.id);
    if (updated) setViewing(updated);
  }, [rentals, viewing?.id]);

  // Натуральная сортировка по № договора (по убыванию), пустые — в конец.
  const naturalCmp = (a: string, b: string) =>
    a.localeCompare(b, "ru", { numeric: true, sensitivity: "base" });
  const sortByContract = (rows: any[]) =>
    [...rows].sort((a, b) => {
      const av = (a.contract_number ?? "").toString();
      const bv = (b.contract_number ?? "").toString();
      if (!av && !bv) return 0;
      if (!av) return 1;
      if (!bv) return -1;
      return naturalCmp(bv, av); // desc
    });

  // Сортировка архивных договоров по дате возврата (фактической, если есть, иначе сроку) — по убыванию.
  const sortByReturnDate = (rows: any[]) =>
    [...rows].sort((a, b) => {
      const getDate = (r: any) =>
        r.status === "returned" && r.returned_at
          ? new Date(r.returned_at).getTime()
          : new Date(r.end_date ?? 0).getTime();
      const da = getDate(a);
      const db = getDate(b);
      if (db !== da) return db - da;
      return naturalCmp(
        (b.contract_number ?? "").toString(),
        (a.contract_number ?? "").toString()
      );
    });

  const filterBySearch = (r: any) => {
    if (!searchQ.trim()) return true;
    const s = searchQ.trim().toLowerCase();
    return (
      (r.contract_number ?? "").toLowerCase().includes(s) ||
      (r.customer?.full_name ?? "").toLowerCase().includes(s) ||
      (r.customer?.phone ?? "").toLowerCase().includes(s) ||
      (r.bike?.model ?? "").toLowerCase().includes(s) ||
      (r.bike?.serial_number ?? "").toLowerCase().includes(s)
    );
  };
  const statusOf = (r: any) => r.status === "pending" ? "pending"
    : r.status === "returned" || r.archived ? "returned"
    : new Date(r.end_date) < new Date() ? "overdue" : "active";
  const extraFilter = (r: any) =>
    (statusFilter === "any" || statusOf(r) === statusFilter) &&
    (payFilter === "any" || (r.payment_source ?? "") === payFilter);
  const applySort = (rows: any[]) => {
    if (sortKey === "default") return rows;
    const val = (r: any): any => {
      switch (sortKey) {
        case "contract": return (r.contract_number ?? "").toString();
        case "start": return new Date(r.start_date ?? 0).getTime();
        case "end": return new Date(r.status === "returned" && r.returned_at ? r.returned_at : r.end_date ?? 0).getTime();
        case "created": return new Date(r.created_at ?? 0).getTime();
        case "amount": return Number(r.amount_paid) || 0;
        case "deposit": return Number(r.deposit) || 0;
        case "status": return statusOf(r);
        case "customer": return r.customer?.full_name ?? "";
        case "bike": return `${r.bike?.model ?? ""} ${r.bike?.serial_number ?? ""}`;
        default: return 0;
      }
    };
    const k = sortDir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = val(a), y = val(b);
      const c = typeof x === "number" ? x - y : naturalCmp(String(x), String(y));
      return c * k;
    });
  };
  const pendingList = applySort((rentals ?? []).filter((r: any) => r.status === "pending" && !r.archived).filter(filterBySearch).filter(extraFilter));
  const baseList = (tab === "archive" ? sortByReturnDate : tab === "all"
    ? (rows: any[]) => [...rows].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    : sortByContract)(
    (rentals ?? []).filter((r: any) =>
      tab === "all" ? true : tab === "archive" ? r.archived : (!r.archived && r.status !== "pending")
    ).filter(filterBySearch).filter(extraFilter)
  );
  const list = applySort(baseList);
  const filtersActive = sortKey !== "default" || statusFilter !== "any" || payFilter !== "any";

  const confirmPending = async (r: any, pay: string) => {
    const err = splitError(pay, issueSplits, Number(r.amount_paid) || 0);
    if (err) return toast.error(err);
    const now = new Date();
    const dur = Math.max(0, new Date(r.end_date).getTime() - new Date(r.start_date).getTime());
    const { error } = await supabase
      .from("rentals")
      .update({ status: "active", ...paymentFields(pay, issueSplits), start_date: now.toISOString(), end_date: new Date(now.getTime() + dur).toISOString() })
      .eq("id", r.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["rentals"] });
    qc.invalidateQueries({ queryKey: ["bikes"] });
    toast.success("Оплачено, велосипед выдан — аренда активна");
    qc.invalidateQueries({ queryKey: ["shift-today"] });
    setIssuing(null);
    setTab("active");
  };

  const cancelPending = async (r: any) => {
    if (!confirm("Отменить договор в процессе?")) return;
    const { error } = await supabase.from("rentals").delete().eq("id", r.id);
    if (error) return toast.error(error.message);
    await supabase.from("bikes").update({ status: "available" }).eq("id", r.bike_id);
    qc.invalidateQueries({ queryKey: ["rentals"] });
    qc.invalidateQueries({ queryKey: ["bikes"] });
    toast.success("Отменено");
  };

  const remove = async (id: string) => {
    if (!confirm("Удалить аренду безвозвратно?")) return;
    const { error } = await supabase.from("rentals").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["rentals"] });
    toast.success("Удалено");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Аренды</h1>
          <p className="text-muted-foreground mt-1">Управление прокатом велосипедов</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" /> Новая аренда</Button></DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Новая аренда</DialogTitle></DialogHeader>
            <NewRentalForm onDone={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["rentals"] }); qc.invalidateQueries({ queryKey: ["bikes"] }); qc.invalidateQueries({ queryKey: ["customers-list"] }); }} />
          </DialogContent>
        </Dialog>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as any)}>
        <TabsList>
          <TabsTrigger value="all">Все</TabsTrigger>
          <TabsTrigger value="active">Активные</TabsTrigger>
          <TabsTrigger value="pending">В процессе{pendingList.length > 0 ? ` (${pendingList.length})` : ""}</TabsTrigger>
          <TabsTrigger value="archive">Архив</TabsTrigger>
        </TabsList>
        <Button variant={filtersActive ? "default" : "outline"} size="sm" className="ml-2" onClick={() => setFilterOpen(true)}>
          <Filter className="h-4 w-4 mr-1" />Фильтр{filtersActive ? " •" : ""}
        </Button>
        <TabsContent value={tab} className="mt-4">
          {tab === "pending" ? (
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Клиент</TableHead>
                      <TableHead>Велосипед</TableHead>
                      <TableHead>Период</TableHead>
                      <TableHead>Создано</TableHead>
                      <TableHead>Возврат до</TableHead>
                      <TableHead>Сумма</TableHead>
                      <TableHead></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pendingList.map((r: any) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-medium">
                          {r.customer?.full_name ?? "Клиент с сайта"}
                          <div className="text-xs text-muted-foreground">{r.customer?.phone ?? ""}</div>
                        </TableCell>
                        <TableCell onClick={(e) => { const bid = r.bike_id ?? r.bike?.id; if (!bid) return; e.stopPropagation(); setViewingBikeId(bid); }}><span className="hover:underline">{r.bike?.model}</span><div className="text-xs text-muted-foreground">{r.bike?.serial_number}</div>{(r.batteries ?? []).length > 0 && <div className="text-xs text-muted-foreground">АКБ: {(r.batteries ?? []).map((b: any) => `№${b.number} (${b.type})`).join(", ")}</div>}</TableCell>
                        <TableCell>{periodLabel(r.period)}</TableCell>
                        <TableCell className="text-xs">{fmtDateTime(r.created_at)}</TableCell>
                        <TableCell className="text-xs">{fmtDateTime(r.end_date)}</TableCell>
                        <TableCell>{fmtMoney(r.amount_paid)}</TableCell>
                        <TableCell className="text-right space-x-1 whitespace-nowrap">
                          <Button size="sm" variant="outline" disabled={!(Array.isArray(r.documents) && r.documents.length > 0)} title={Array.isArray(r.documents) && r.documents.length > 0 ? "Открыть договор для печати" : "Документы ещё не созданы"} onClick={async () => {
                            const docs: any[] = Array.isArray(r.documents) ? r.documents : [];
                            const win = window.open("", "_blank");
                            const main = docs[0];
                            const { data } = await supabase.storage.from("rental-docs").createSignedUrl(main.path, 60 * 60);
                            if (data?.signedUrl) { if (win) win.location.href = data.signedUrl; else window.open(data.signedUrl, "_blank"); }
                            else { win?.close(); toast.error("Не удалось открыть договор"); }
                            if (docs.length > 1) setViewing(r);
                          }}>
                            <FileText className="h-4 w-4 mr-1" />Печать договора
                          </Button>
                          <Button size="sm" onClick={() => { setIssuePay("cash"); setIssueSplits([]); setIssuing(r); }}>
                            <Check className="h-4 w-4 mr-1" />Выдать велосипед
                          </Button>
                          <Button size="icon" variant="ghost" onClick={() => cancelPending(r)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {pendingList.length === 0 && (
                      <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">Нет договоров в процессе</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ) : (
          <>
          <div className="relative max-w-md mb-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Поиск по № договора, клиенту, телефону, велосипеду…" className="pl-9" />
            {searchQ && (
              <button onClick={() => setSearchQ("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>№ договора</TableHead>
                    <TableHead>Клиент</TableHead>
                    <TableHead>Велосипед</TableHead>
                    <TableHead>Период</TableHead>
                    <TableHead>Начало</TableHead>
                    <TableHead>Возврат до / факт</TableHead>
                    <TableHead>Оплачено</TableHead>
                    <TableHead>Залог</TableHead>
                    <TableHead>Источник</TableHead>
                    <TableHead>Статус</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((r: any) => {
                    const overdue = r.status === "active" && new Date(r.end_date) < new Date();
                    const shownNotes = clientNotes(r.notes);
                    return (
                      <TableRow key={r.id} className="cursor-pointer" onClick={() => setViewing(r)}>
                        <TableCell className="font-mono text-xs">{r.contract_number ?? "—"}</TableCell>
                        <TableCell onClick={async (e) => {
                          const cid = r.customer_id ?? r.customer?.id;
                          if (!cid) return;
                          e.stopPropagation();
                          const { data } = await supabase.from("customers").select("*").eq("id", cid).maybeSingle();
                          setViewingCustomer(data ?? r.customer);
                        }}>
                          <div className="font-medium hover:underline">{r.customer?.full_name ?? "Клиент"}</div>
                          <div className="text-xs text-muted-foreground">{r.customer?.phone ?? ""}</div>
                          {shownNotes && <div className="text-xs italic text-amber-600 mt-1">📝 {shownNotes}</div>}
                        </TableCell>
                        <TableCell onClick={(e) => { const bid = r.bike_id ?? r.bike?.id; if (!bid) return; e.stopPropagation(); setViewingBikeId(bid); }}><span className="hover:underline">{r.bike?.model}</span><div className="text-xs text-muted-foreground">{r.bike?.serial_number}</div>{(r.batteries ?? []).length > 0 && <div className="text-xs text-muted-foreground">АКБ: {(r.batteries ?? []).map((b: any) => `№${b.number} (${b.type})`).join(", ")}</div>}</TableCell>
                        <TableCell>{periodLabel(r.period)}</TableCell>
                        <TableCell className="text-xs">{fmtDateTime(r.start_date)}</TableCell>
                        <TableCell className="text-xs">
                          {r.status === "returned" ? (
                            <span className="text-muted-foreground">Возвращён: {fmtDateTime(r.returned_at)}</span>
                          ) : fmtDateTime(r.end_date)}
                        </TableCell>
                        <TableCell>{fmtMoney(r.amount_paid)}</TableCell>
                        <TableCell className="text-xs">
                          {Number(r.deposit) > 0 ? (
                            <>
                              <div>{fmtMoney(r.deposit)}</div>
                              {r.status === "returned" && (
                                <div className="text-muted-foreground">
                                  возврат: {fmtMoney(r.deposit_returned)}
                                  {Number(r.damage_charge) > 0 && <>, ущерб: {fmtMoney(r.damage_charge)}</>}
                                </div>
                              )}
                            </>
                          ) : "—"}
                        </TableCell>
                        <TableCell className="text-xs">{sourceLabel(r.payment_source, r.payment_splits)}</TableCell>
                        <TableCell>
                          {r.status === "pending" ? <Badge variant="outline">В процессе</Badge>
                            : r.status === "returned" ? <Badge variant="secondary">Возвращён</Badge>
                            : overdue ? <Badge variant="destructive">Просрочка</Badge>
                            : <Badge>Активна</Badge>}
                        </TableCell>
                        <TableCell className="text-right space-x-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {(Array.isArray(r.documents) && r.documents.length > 0) && (
                            <Button size="icon" variant="ghost" onClick={() => setViewing(r)} title="Документы">
                              <FileText className="h-4 w-4" />
                            </Button>
                          )}
                          {r.status === "active" && (
                            <>
                              <Button size="sm" variant="outline" onClick={() => setExtending(r)}>
                                <Clock className="h-3.5 w-3.5 mr-1" />Продлить
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => setReturning(r)}>
                                <Check className="h-4 w-4 mr-1" />Возврат
                              </Button>
                            </>
                          )}
                          {isOwner && (
                            <Button size="icon" variant="ghost" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {list.length === 0 && (
                    <TableRow><TableCell colSpan={11} className="text-center text-muted-foreground py-8">{tab === "archive" ? "Архив пуст" : tab === "all" ? "Договоров нет" : "Активных аренд нет"}</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
            </Card>
            </>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={!!issuing} onOpenChange={(o) => !o && setIssuing(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Выдача велосипеда</DialogTitle></DialogHeader>
          {issuing && (
            <div className="space-y-3">
              <div className="text-sm">
                Договор №{issuing.contract_number ?? "—"} · {issuing.customer?.full_name ?? ""}<br />
                {issuing.bike?.model} №{issuing.bike?.serial_number} · к оплате {fmtMoney(issuing.amount_paid)}
              </div>
              <div className="space-y-2">
                <Label>Форма оплаты</Label>
                <PaymentPicker value={issuePay} splits={issueSplits} total={Number(issuing.amount_paid) || 0}
                  onChange={(v, sp) => { setIssuePay(v); setIssueSplits(sp); }} />
              </div>
              <Button className="w-full" onClick={() => confirmPending(issuing, issuePay)}>Выдать велосипед</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={filterOpen} onOpenChange={setFilterOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Фильтр и сортировка</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>Сортировать по</Label>
              <Select value={sortKey} onValueChange={setSortKey}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">По умолчанию</SelectItem>
                  <SelectItem value="contract">Номеру договора</SelectItem>
                  <SelectItem value="created">Дате создания</SelectItem>
                  <SelectItem value="start">Дате аренды</SelectItem>
                  <SelectItem value="end">Дате возврата</SelectItem>
                  <SelectItem value="amount">Сумме</SelectItem>
                  <SelectItem value="deposit">Залогу</SelectItem>
                  <SelectItem value="status">Статусу</SelectItem>
                  <SelectItem value="customer">Клиенту</SelectItem>
                  <SelectItem value="bike">Велосипеду</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Порядок</Label>
              <Select value={sortDir} onValueChange={(v) => setSortDir(v as any)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="desc">По убыванию</SelectItem>
                  <SelectItem value="asc">По возрастанию</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Статус</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Любой</SelectItem>
                  <SelectItem value="pending">В процессе</SelectItem>
                  <SelectItem value="active">Активна</SelectItem>
                  <SelectItem value="overdue">Просрочка</SelectItem>
                  <SelectItem value="returned">Возвращён</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Форма оплаты</Label>
              <Select value={payFilter} onValueChange={setPayFilter}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Любая</SelectItem>
                  {PAYMENT_SOURCES.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => { setSortKey("default"); setSortDir("desc"); setStatusFilter("any"); setPayFilter("any"); }}>Сбросить</Button>
              <Button className="flex-1" onClick={() => setFilterOpen(false)}>Готово</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ReturnDialog rental={returning} onClose={() => setReturning(null)} onDone={() => { setReturning(null); qc.invalidateQueries({ queryKey: ["rentals"] }); qc.invalidateQueries({ queryKey: ["bikes"] }); }} />
      <ExtendDialog rental={extending} onClose={() => setExtending(null)} onDone={() => { setExtending(null); qc.invalidateQueries({ queryKey: ["rentals"] }); }} />
      <RentalDetailsDialog rental={viewing} onClose={() => setViewing(null)} />
      <HistoryDialog customer={viewingCustomer} onClose={() => setViewingCustomer(null)} />
      <BikeCardDialog bikeId={viewingBikeId} onClose={() => setViewingBikeId(null)} />
    </div>
  );
}

function ReturnDialog({ rental, onClose, onDone }: { rental: any; onClose: () => void; onDone: () => void }) {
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
    try {
      const returnedAt = new Date();
      const damageNum = Number(damage) || 0;
      const otherNum = Number(otherCharge) || 0;
      const depositRetNum = Number(depositReturned) || 0;

      // Generate Return Act PDF and append to documents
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
          const { overridesForLocation, cityNameForLocation } = await import("@/lib/contract-templates");
          const tplOv = await overridesForLocation((full as any).bike?.location_id);
          const city = await cityNameForLocation((full as any).bike?.location_id);
          const rentalOv = ((full as any).document_overrides ?? {}) as any;
          const ov = { ...tplOv, ...rentalOv, lessor: tplOv.lessor ?? rentalOv.lessor } as any;
          const { buildReturnActPdfBlob } = await import("@/lib/contract-pdf");
          const startDate = (full as any).start_date ? new Date((full as any).start_date) : new Date((full as any).created_at);
          const endDate = (full as any).end_date ? new Date((full as any).end_date) : returnedAt;
          const periodDays = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / 86400_000));
          const contractData = {
            contractNumber: (full as any).contract_number || "—",
            date: startDate,
            city,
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
            periodDays,
            startDate, endDate,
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
      } as any).eq("id", rental.id);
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
    } catch (e: any) {
      setBusy(false);
      toast.error(e.message ?? "Ошибка");
    }
  };


  return (
    <Dialog open={!!rental} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Оформить возврат</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="text-sm text-muted-foreground">Залог по договору: <b>{fmtMoney(rental.deposit)}</b></div>
          <div className="space-y-2">
            <Label>Сколько возвращаем клиенту, ₽</Label>
            <Input type="number" step="0.01" value={depositReturned} onChange={(e) => setDepositReturned(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Удержание за поломки, ₽</Label>
            <Input type="number" step="0.01" value={damage} onChange={(e) => setDamage(e.target.value)} />
          </div>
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
          <div className="space-y-2">
            <Label>Прочие расходы, ₽ (если залога не хватило)</Label>
            <Input type="number" step="0.01" value={otherCharge} onChange={(e) => setOtherCharge(e.target.value)} />
            <p className="text-xs text-muted-foreground">Доплата сверх залога — попадёт в отчёт отдельной колонкой.</p>
          </div>
          <div className="text-xs text-muted-foreground">
            Удержано из залога: {fmtMoney((Number(rental.deposit) || 0) - (Number(depositReturned) || 0))}
          </div>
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
                placeholder="Что нужно сделать (например: заменить тормозные колодки, подтянуть спицы)"
              />
            )}
          </div>
          <Button onClick={submit} disabled={busy} className="w-full">{busy ? "..." : "Подтвердить возврат"}</Button>

        </div>
      </DialogContent>
    </Dialog>
  );
}

function ExtendDialog({ rental, onClose, onDone }: { rental: any; onClose: () => void; onDone: () => void }) {
  const [days, setDays] = useState("7");
  const [extra, setExtra] = useState("0");
  const [extendNote, setExtendNote] = useState("");
  const [extendPayment, setExtendPayment] = useState<string>("cash");
  const [extendSplits, setExtendSplits] = useState<PaymentSplit[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (rental) { setDays("7"); setExtra("0"); setExtendNote(""); setExtendPayment(rental.payment_source && rental.payment_source !== MIXED_PAYMENT ? rental.payment_source : "cash"); setExtendSplits([]); } }, [rental]);

  if (!rental) return null;

  const submit = async () => {
    const splitErr = splitError(extendPayment, extendSplits, Number(extra) || 0);
    if (splitErr) return toast.error(splitErr);
    setBusy(true);
    const newEnd = new Date(new Date(rental.end_date).getTime() + (Number(days) || 0) * 86400_000).toISOString();
    const payLabel = extendPayment === MIXED_PAYMENT ? paymentLabelOf(extendPayment, extendSplits) : (PAYMENT_SOURCES.find((p) => p.value === extendPayment)?.label ?? extendPayment);
    let mergedNotes = rental.notes ?? "";
    const stamp = new Date().toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const parts = [`+${Number(days) || 0} дн.`, `оплата: ${payLabel}`];
    if (Number(extra) > 0) parts.push(`доплата: ${Number(extra)} ₽`);
    if (extendNote.trim()) parts.push(extendNote.trim());
    const line = `[Продление ${stamp}] ${parts.join("; ")}`;
    mergedNotes = mergedNotes ? `${mergedNotes}\n${line}` : line;
    const { error } = await supabase.from("rentals").update({
      end_date: newEnd,
      amount_paid: Number(rental.amount_paid) + (Number(extra) || 0),
      notes: mergedNotes || null,
    }).eq("id", rental.id);
    if (!error) {
      await (supabase.from("rental_extensions") as any).insert({
        rental_id: rental.id, location_id: rental.bike?.location_id ?? null,
        days: Number(days) || 0, amount: Number(extra) || 0, ...paymentFields(extendPayment, extendSplits),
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
            <PaymentPicker value={extendPayment} splits={extendSplits} total={Number(extra) || 0}
              onChange={(v, sp) => { setExtendPayment(v); setExtendSplits(sp); }} />
          </div>
          <div className="space-y-2"><Label>Заметка к продлению</Label><Textarea value={extendNote} onChange={(e) => setExtendNote(e.target.value)} rows={2} placeholder="Например: бесплатный день, договорённость, причина продления…" /></div>
          <Button onClick={submit} disabled={busy} className="w-full">{busy ? "..." : "Продлить"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}


export function RentalDetailsDialog({ rental, onClose }: { rental: any; onClose: () => void }) {
  const { isOwner } = useAuth();
  const qc = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const { data: urls } = useQuery({
    queryKey: ["rental-doc-urls", rental?.id, (rental?.documents ?? []).map((d: any) => d.path).join(",")],
    enabled: !!rental && Array.isArray(rental?.documents) && rental.documents.length > 0,
    queryFn: async () => {
      const docs: DocItem[] = rental.documents;
      const out: Record<string, string> = {};
      await Promise.all(docs.map(async (d) => {
        const { data } = await supabase.storage.from("rental-docs").createSignedUrl(d.path, 60 * 60);
        if (data?.signedUrl) out[d.path] = data.signedUrl;
      }));
      return out;
    },
  });

  const { data: extra } = useQuery({
    queryKey: ["rental-details-extra", rental?.id, (rental?.battery_ids ?? []).join(",")],
    enabled: !!rental,
    queryFn: async () => {
      const sb = supabase as any;
      const ids: string[] = rental.battery_ids ?? [];
      const [c, b, e] = await Promise.all([
        rental.customer_id ? sb.from("customers").select("additional_phone,additional_phone_owner,lead_source,contact_channel,contact_login").eq("id", rental.customer_id).maybeSingle() : Promise.resolve({ data: null }),
        ids.length ? sb.from("batteries").select("number").in("id", ids) : Promise.resolve({ data: [] }),
        sb.from("rental_extensions").select("amount").eq("rental_id", rental.id),
      ]);
      return {
        customer: c.data,
        batteries: (b.data ?? []).map((x: any) => x.number),
        extTotal: (e.data ?? []).reduce((s: number, x: any) => s + Number(x.amount || 0), 0),
      };
    },
  });

  if (!rental) return null;
  const fmtShort = (d: string) => d ? new Date(d).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—";
  const docs: DocItem[] = Array.isArray(rental.documents) ? rental.documents : [];
  const isImage = (name: string) => /\.(jpe?g|png|gif|webp|heic|bmp)$/i.test(name);

  const removeDoc = async (d: DocItem) => {
    if (!confirm(`Удалить файл «${d.name}»?`)) return;
    await supabase.storage.from("rental-docs").remove([d.path]);
    const next = docs.filter((x) => x.path !== d.path);
    const { error } = await supabase.from("rentals").update({ documents: next as any }).eq("id", rental.id);
    if (error) return toast.error(error.message);
    toast.success("Файл удалён");
    qc.invalidateQueries({ queryKey: ["rentals"] });
  };

  const onUploadMore = async (items: DocItem[]) => {
    const next = [...docs, ...items];
    const { error } = await supabase.from("rentals").update({ documents: next as any }).eq("id", rental.id);
    if (error) return toast.error(error.message);
    toast.success("Файлы добавлены");
    qc.invalidateQueries({ queryKey: ["rentals"] });
  };

  return (
    <Dialog open={!!rental} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2 flex-wrap">
          Аренда {rental.contract_number ? `№ ${rental.contract_number}` : ""}
          <Badge variant={rental.status === "returned" ? "secondary" : "default"} className="rounded-full">
            {rental.status === "returned" ? "Возвращён" : rental.status === "pending" ? "В процессе" : "Активна"}
          </Badge>
        </DialogTitle></DialogHeader>
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <Info label="Клиент" value={rental.customer?.full_name ?? "—"} />
            <Info label="Телефон" value={rental.customer?.phone ?? "—"} />
            {(extra?.customer?.additional_phone ?? rental.customer?.additional_phone) && (
              <Info
                label={`Доп. телефон${(extra?.customer?.additional_phone_owner ?? rental.customer?.additional_phone_owner) ? ` · ${extra?.customer?.additional_phone_owner ?? rental.customer?.additional_phone_owner}` : ""}`}
                value={extra?.customer?.additional_phone ?? rental.customer?.additional_phone}
              />
            )}
            <Info label="Велосипед" value={`${rental.bike?.model ?? ""} · ${rental.bike?.serial_number ?? ""}${extra?.batteries?.length ? ` · АКБ ${extra.batteries.join(", ")}` : ""}`} />
            <Info label="Период" value={`${periodLabel(rental.period)} · ${fmtShort(rental.start_date)}–${fmtShort(rental.end_date)}`} />
            <Info label="Стоимость аренды" value={fmtMoney(rentalPrice(rental, Number(extra?.extTotal ?? 0)))} />
            <Info label="Оплачено" value={fmtMoney(rental.amount_paid)} />
            <Info label="Залог" value={fmtMoney(rental.deposit)} />
            <Info label="Источник оплаты" value={sourceLabel(rental.payment_source, rental.payment_splits)} />
            <Info label="Канал связи" value={[extra?.customer?.contact_channel, extra?.customer?.contact_login].filter(Boolean).join(" · ") || "—"} />
            <Info label="Откуда пришёл" value={extra?.customer?.lead_source || "—"} />
            {rental.status === "returned" && <>
              <Info label="Дата возврата" value={fmtDateTime(rental.returned_at)} />
              <Info label="Возвращено залога" value={fmtMoney(rental.deposit_returned)} />
              <Info label="Удержано за поломки" value={fmtMoney(rental.damage_charge)} />
              {Number(rental.damage_charge) > 0 && (
                <Info label="Оплата штрафа" value={sourceLabel(rental.damage_payment_source)} />
              )}
              {Number(rental.other_charge) > 0 && (
                <Info label="Прочие расходы" value={fmtMoney(rental.other_charge)} />
              )}
            </>}
          </div>
          {rental.notes && (
            <div>
              <div className="text-xs text-muted-foreground mb-1">Заметки</div>
              <div className="bg-muted rounded p-3 whitespace-pre-wrap">{rental.notes}</div>
            </div>
          )}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs text-muted-foreground">Документы и фото ({docs.length})</div>
              <Button type="button" size="sm" variant="outline" onClick={() => setEditOpen(true)}>
                Изменить и перегенерировать
              </Button>
            </div>
            {docs.length === 0 && <p className="text-muted-foreground mb-2">Не прикреплены</p>}
            <div className="grid grid-cols-3 gap-2 mb-3">
              {docs.map((d) => {
                const url = urls?.[d.path];
                const isVideo = /\.(mp4|mov|webm|mkv|3gp)$/i.test(d.name);
                return (
                  <div key={d.path} className="relative group border rounded overflow-hidden hover:border-primary transition">
                    <a href={url} target="_blank" rel="noreferrer" className="block">
                      {url && isImage(d.name) ? (
                        <img src={url} alt={d.name} className="w-full h-32 object-cover" />
                      ) : url && isVideo ? (
                        <video src={url} className="w-full h-32 object-cover bg-black" muted playsInline preload="metadata" />
                      ) : (
                        <div className="h-32 flex flex-col items-center justify-center bg-muted text-xs p-2 text-center">
                          <FileText className="h-6 w-6 mb-1" />
                          <span className="truncate w-full">{d.name}</span>
                        </div>
                      )}
                    </a>
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); void removeDoc(d); }}
                      className="absolute top-1 right-1 bg-background/90 border rounded p-1 opacity-0 group-hover:opacity-100 transition"
                      aria-label="Удалить"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </button>
                  </div>
                );
              })}
            </div>
            <DocsUpload value={[]} onChange={onUploadMore} folder={`rentals/${rental.id}`} />
            <p className="text-xs text-muted-foreground mt-1">Можно загрузить PDF, фото и видео — они добавятся во вложения.</p>
          </div>
        </div>
        {editOpen && (
          <EditContractDialog
            rental={rental}
            docs={docs}
            onClose={() => setEditOpen(false)}
            onDone={() => {
              setEditOpen(false);
              qc.invalidateQueries({ queryKey: ["rentals"] });
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditContractDialog({ rental, docs, onClose, onDone }: { rental: any; docs: DocItem[]; onClose: () => void; onDone: () => void }) {
  const { isOwner } = useAuth();
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [editorTab, setEditorTab] = useState<"data" | "contract" | "handover" | "pricing" | "lessor">("data");
  const [currentBikeId, setCurrentBikeId] = useState<string>(rental.bike_id ?? "");
  // contract / rental fields
  const [contractNumber, setContractNumber] = useState(rental.contract_number ?? "");
  const [date, setDate] = useState<string>(() => toLocalInput(new Date(rental.start_date ?? Date.now())));
  const [amount, setAmount] = useState(String(rental.amount_paid ?? 0));
  const [rentalPriceEdit, setRentalPriceEdit] = useState("");
  const [deposit, setDeposit] = useState(String(rental.deposit ?? 0));
  const [periodDaysVal, setPeriodDaysVal] = useState(String(periodDays(rental.period)));
  const [returnAt, setReturnAt] = useState<string>(() => toLocalInput(new Date(rental.end_date ?? Date.now())));
  // document overrides
  const [contractOv, setContractOv] = useState<Record<string, string>>({});
  const [handoverOv, setHandoverOv] = useState<Record<string, string>>({});
  const [pricingOv, setPricingOv] = useState<{ label: string; price: string }[] | null>(null);
  const [lessorOv, setLessorOv] = useState<{ name: string; address: string; phone: string; email: string; signLabel: string } | null>(null);
  const [introContract, setIntroContract] = useState<string>("");
  const [introHandover, setIntroHandover] = useState<string>("");
  const [contractBlocks, setContractBlocks] = useState<{ id: string; type: string; text: string }[]>([]);
  const [handoverBlocks, setHandoverBlocks] = useState<{ id: string; type: string; text: string }[]>([]);
  const [extraContract, setExtraContract] = useState<{ id: string; type: "h" | "p" | "ul"; text: string }[]>([]);
  const [extraHandover, setExtraHandover] = useState<{ id: string; type: "h" | "p" | "ul"; text: string }[]>([]);
  // customer
  const [fullName, setFullName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [passportType, setPassportType] = useState<string>("Паспорт РФ");
  const [passportSn, setPassportSn] = useState("");
  const [passportIssuedBy, setPassportIssuedBy] = useState("");
  const [passportIssuedDate, setPassportIssuedDate] = useState("");
  const [regAddress, setRegAddress] = useState("");
  const [actualAddress, setActualAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [additionalPhone, setAdditionalPhone] = useState("");
  const [additionalPhoneOwner, setAdditionalPhoneOwner] = useState("");
  // bike
  const [model, setModel] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const [frameNumber, setFrameNumber] = useState("");
  const [motorNumber, setMotorNumber] = useState("");
  const [color, setColor] = useState("");
  const [estimatedValue, setEstimatedValue] = useState("0");
  const [batteryCount, setBatteryCount] = useState("2");
  const [batteryType, setBatteryType] = useState<string>("60V21Ah");
  const [bikeBrand, setBikeBrand] = useState<BikeBrand>("Wenbox");
  const [selectedBatteryIds, setSelectedBatteryIds] = useState<string[]>(Array.isArray(rental.battery_ids) ? rental.battery_ids : []);
  const [notesEdit, setNotesEdit] = useState<string>(rental.notes ?? "");
  const [paymentSourceEdit, setPaymentSourceEdit] = useState<string>(rental.payment_source ?? "cash");
  const [paymentSplitsEdit, setPaymentSplitsEdit] = useState<PaymentSplit[]>(cleanSplits(rental.payment_splits));
  const isCustomPassport = passportType !== "Паспорт РФ";

  const { data: batteryTypes, refetch: refetchBatteryTypes } = useQuery({
    queryKey: ["battery-types"],
    queryFn: async () => (await supabase.from("battery_types").select("id,name").order("name")).data ?? [],
  });

  const { data: editableBatteries } = useQuery({
    queryKey: ["batteries-editable", rental.id, locationId ?? cityId],
    queryFn: async () => {
      const own = (Array.isArray(rental.battery_ids) ? rental.battery_ids : []) as string[];
      let availQ = (supabase as any).from("batteries").select("id,number,type,status").eq("status", "available");
      if (locationId) availQ = availQ.eq("location_id", locationId);
      else if (cityLocationIds.length > 0) availQ = availQ.in("location_id", cityLocationIds);
      const [avail, owned] = await Promise.all([
        availQ,
        own.length ? (supabase as any).from("batteries").select("id,number,type,status").in("id", own) : Promise.resolve({ data: [] }),
      ]);
      const map = new Map<string, any>();
      [...((avail.data) ?? []), ...((owned.data) ?? [])].forEach((b: any) => map.set(b.id, b));
      return [...map.values()].sort((a, b) => String(a.number).localeCompare(String(b.number)));
    },
  });

  const { data: swapBikes } = useQuery({
    enabled: isOwner,
    queryKey: ["bikes-swap", locationId ?? cityId, rental.bike_id],
    queryFn: async () => {
      let q = supabase.from("bikes").select("id,model,serial_number,frame_number,motor_number,color,estimated_value,battery_count,status,location_id").eq("status", "available");
      if (locationId) q = q.eq("location_id", locationId);
      else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
      const { data: avail } = await q;
      const list = [...(avail ?? [])];
      // добавим текущий велосипед аренды, чтобы его можно было увидеть выбранным
      if (rental.bike_id && !list.some((b: any) => b.id === rental.bike_id)) {
        const { data: cur } = await supabase.from("bikes").select("id,model,serial_number,frame_number,motor_number,color,estimated_value,battery_count,status,location_id").eq("id", rental.bike_id).maybeSingle();
        if (cur) list.push(cur);
      }
      return list.slice().sort((a: any, b: any) => {
        const m = String(a.model ?? "").localeCompare(String(b.model ?? ""), "ru", { numeric: true, sensitivity: "base" });
        if (m !== 0) return m;
        return String(a.serial_number ?? "").localeCompare(String(b.serial_number ?? ""), "ru", { numeric: true, sensitivity: "base" });
      });
    },
  });

  const swapBikeTo = async (newBikeId: string) => {
    if (!newBikeId || newBikeId === currentBikeId) return;
    const b = (swapBikes ?? []).find((x: any) => x.id === newBikeId);
    if (!b) return;
    const mod = await import("@/lib/contract-pdf");
    const full = rentalBikeFields(b);
    setCurrentBikeId(newBikeId);
    setModel(full.model);
    setSerialNumber(full.serial_number);
    setFrameNumber(full.frame_number);
    setMotorNumber(full.motor_number);
    setColor(full.color);
    setEstimatedValue(String(full.estimated_value));
    setBatteryCount(String(full.battery_count));
      const brand = mod.detectBikeBrand(full.model);
      setBikeBrand(brand);
      setPricingOv(mod.defaultPricingForBrand(brand).map((p) => ({ label: p.label, price: String(p.price) })));
  };

  useEffect(() => {
    (async () => {
      const [c, b, extensions] = await Promise.all([
        rental.customer_id ? supabase.from("customers").select("*").eq("id", rental.customer_id).maybeSingle() : Promise.resolve({ data: null } as any),
        rental.bike_id ? supabase.from("bikes").select("*").eq("id", rental.bike_id).maybeSingle() : Promise.resolve({ data: null } as any),
        supabase.from("rental_extensions").select("amount").eq("rental_id", rental.id),
      ]);
      if (extensions.error) {
        toast.error(extensions.error.message);
        return;
      }
      setRentalPriceEdit(String(rentalPrice(rental, (extensions.data ?? []).reduce((sum, extension) => sum + Number(extension.amount), 0))));
      const cu = c.data ?? {};
      setFullName(cu.full_name ?? "");
      setBirthDate(cu.birth_date ?? "");
      setPassportType(cu.passport_type ?? "Паспорт РФ");
      setPassportSn(cu.passport_series_number ?? "");
      setPassportIssuedBy(cu.passport_issued_by ?? "");
      setPassportIssuedDate(cu.passport_issued_date ?? "");
      setRegAddress(cu.registration_address ?? "");
      setActualAddress(cu.actual_address ?? "");
      setPhone(cu.phone ?? "");
      setAdditionalPhone(cu.additional_phone ?? "");
      setAdditionalPhoneOwner(cu.additional_phone_owner ?? "");
      const bk = b.data ?? {};
      setModel(bk.model ?? "");
      setSerialNumber(bk.serial_number ?? "");
      setFrameNumber(bk.frame_number ?? "");
      setMotorNumber(bk.motor_number ?? "");
      setColor(bk.color ?? "");
      setEstimatedValue(String(bk.estimated_value ?? 0));
      const ov = (rental.document_overrides ?? {}) as any;
      setBatteryCount(String(rentalBatteryCount(rental.battery_ids ?? [], ov.bikeBatteryCount ?? bk.battery_count ?? 2)));
      setBatteryType(String(ov.bikeBatteryType ?? "60V21Ah"));
      const mod = await import("@/lib/contract-pdf");
      const brand = mod.detectBikeBrand(bk.model);
      setBikeBrand(brand);
      setContractBlocks(mod.DEFAULT_CONTRACT_BLOCKS as any);
      setHandoverBlocks(mod.DEFAULT_HANDOVER_BLOCKS as any);
      // Подтягиваем шаблон пункта проката, если у договора нет своих правок
      const { overridesForLocation } = await import("@/lib/contract-templates");
      const tpl: any = await overridesForLocation(bk.location_id ?? null);
      setContractOv(ov.contract ?? tpl.contract ?? {});
      setHandoverOv(ov.handover ?? tpl.handover ?? {});
      setIntroContract(ov.introContract ?? tpl.introContract ?? mod.DEFAULT_CONTRACT_INTRO);
      setIntroHandover(ov.introHandover ?? tpl.introHandover ?? mod.DEFAULT_HANDOVER_INTRO);
      setLessorOv(ov.lessor ?? tpl.lessor ?? mod.DEFAULT_LESSOR);
      setExtraContract(ov.extraContract ?? tpl.extraContract ?? []);
      setExtraHandover(ov.extraHandover ?? tpl.extraHandover ?? []);
      const defPricing = mod.defaultPricingForBrand(brand);
      const pricing = (ov.pricing as { label: string; price: number | string }[] | undefined) ?? defPricing;
      setPricingOv(pricing.map((p) => ({ label: p.label, price: String(p.price) })));
      setLoaded(true);
    })();
  }, [rental.id]);

  // when brand changes manually, reload pricing defaults if user hasn't customised
  const reloadPricingForBrand = async (brand: BikeBrand) => {
    const mod = await import("@/lib/contract-pdf");
    setPricingOv(mod.defaultPricingForBrand(brand).map((p) => ({ label: p.label, price: String(p.price) })));
  };

  const submit = async () => {
    setBusy(true);
    try {
      const agreedPrice = parseRentalPrice(rentalPriceEdit);
      const { buildContractPdfBlob, buildHandoverPdfBlob, buildDamagePricingPdfBlob } = await import("@/lib/contract-pdf");
      let targetBikeId = currentBikeId;
      let bikeChanged = isOwner && targetBikeId !== rental.bike_id;
      let replacementFields: ReturnType<typeof rentalBikeFields> | undefined;
      // Resolve manually entered model/number before generating documents, not afterwards.
      if (!bikeChanged && targetBikeId && model.trim() && serialNumber.trim()) {
        let mq = supabase.from("bikes").select("id,model,serial_number,frame_number,motor_number,color,estimated_value,battery_count")
          .eq("model", model.trim()).eq("serial_number", serialNumber.trim());
        const swapLoc = rental.bike?.location_id ?? locationId;
        if (swapLoc) mq = mq.eq("location_id", swapLoc);
        const { data: match, error: matchError } = await mq.maybeSingle();
        if (matchError) throw matchError;
        if (match && match.id !== rental.bike_id) {
          targetBikeId = match.id;
          bikeChanged = true;
          replacementFields = rentalBikeFields(match);
        }
      }
      const startDate = new Date(date);
      const endDate = returnAt ? new Date(returnAt) : new Date(startDate.getTime() + (Number(periodDaysVal) || 0) * 86400_000);
      const effectivePeriodDays = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / 86400_000));
      const { cityNameForLocation } = await import("@/lib/contract-templates");
      const city = await cityNameForLocation(rental.bike?.location_id ?? locationId);
      const contractData = {
        contractNumber: contractNumber || "—",
        date: startDate,
        city,
        customer: {
          full_name: fullName,
          phone: normalizePhone(phone),
          birth_date: birthDate || null,
          passport_type: passportType || "Паспорт РФ",
          passport_series_number: passportSn || null,
          passport_issued_by: passportIssuedBy || null,
          passport_issued_date: passportIssuedDate || null,
          registration_address: regAddress || null,
          actual_address: actualAddress || null,
          additional_phone: normalizePhone(additionalPhone),
          additional_phone_owner: additionalPhoneOwner.trim() || null,
        },
        bike: {
          model, serial_number: serialNumber, frame_number: frameNumber, motor_number: motorNumber,
          color, estimated_value: Number(estimatedValue) || 0,
          ...replacementFields,
          battery_count: rentalBatteryCount(selectedBatteryIds, batteryCount),
          battery_type: batteryType || "60V21Ah",
          battery_numbers: (editableBatteries ?? []).filter((b: any) => selectedBatteryIds.includes(b.id)).map((b: any) => b.number),
        },
        periodDays: effectivePeriodDays,
        startDate, endDate,
        amount: agreedPrice,
        deposit: Number(deposit) || 0,
      };
      const overrides = {
        rentalPrice: agreedPrice,
        contract: contractOv,
        handover: handoverOv,
        pricing: (pricingOv ?? []).map((p) => ({ label: p.label, price: /^\d+$/.test(p.price.trim()) ? Number(p.price) : p.price })),
        lessor: lessorOv ?? undefined,
        introContract,
        introHandover,
        extraContract,
        extraHandover,
        bikeBatteryCount: rentalBatteryCount(selectedBatteryIds, batteryCount),
        bikeBatteryType: batteryType || "60V21Ah",
        bikeBatteryNumbers: (editableBatteries ?? []).filter((b: any) => selectedBatteryIds.includes(b.id)).map((b: any) => b.number),
      };
      const [contractBlob, handoverBlob, pricingBlob] = await Promise.all([
        buildContractPdfBlob(contractData, overrides),
        buildHandoverPdfBlob(contractData, overrides),
        buildDamagePricingPdfBlob(contractData, bikeBrand, overrides),
      ]);
      const stamp = Date.now();
      const safeNumber = String(contractData.contractNumber).replace(/[^a-zA-Zа-яА-Я0-9_-]/g, "_");
      const newDocs: DocItem[] = [
        { name: `Договор_${safeNumber}.pdf`, path: `rentals/${rental.id}/contract-${stamp}.pdf` },
        { name: `Акт_приёма-передачи_${safeNumber}.pdf`, path: `rentals/${rental.id}/handover-${stamp}.pdf` },
        { name: `Приложение2_Прайс_${bikeBrand}_${safeNumber}.pdf`, path: `rentals/${rental.id}/pricing-${stamp}.pdf` },
      ];
      await Promise.all([
        supabase.storage.from("rental-docs").upload(newDocs[0].path, contractBlob, { contentType: "application/pdf", upsert: true }),
        supabase.storage.from("rental-docs").upload(newDocs[1].path, handoverBlob, { contentType: "application/pdf", upsert: true }),
        supabase.storage.from("rental-docs").upload(newDocs[2].path, pricingBlob, { contentType: "application/pdf", upsert: true }),
      ]);
      const oldAuto = docs.filter((d) => /\/(contract|handover|pricing)-\d+\.pdf$/.test(d.path));
      if (oldAuto.length > 0) {
        await supabase.storage.from("rental-docs").remove(oldAuto.map((d) => d.path));
      }
      const kept = docs.filter((d) => !/\/(contract|handover|pricing)-\d+\.pdf$/.test(d.path));
      const finalDocs = [...kept, ...newDocs];
      // also persist customer field updates
      if (rental.customer_id) {
        await supabase.from("customers").update({
          full_name: fullName,
          phone: normalizePhone(phone),
          birth_date: birthDate || null,
          passport_type: passportType || "Паспорт РФ",
          passport_series_number: passportSn || null,
          passport_issued_by: passportIssuedBy || null,
          passport_issued_date: passportIssuedDate || null,
          registration_address: regAddress || null,
          actual_address: actualAddress || null,
          additional_phone: normalizePhone(additionalPhone),
          additional_phone_owner: additionalPhoneOwner.trim() || null,
        }).eq("id", rental.customer_id);
      }
      const updatePayload: any = {
        documents: finalDocs as any,
        contract_number: contractNumber || null,
        amount_paid: Number(amount) || 0,
        deposit: Number(deposit) || 0,
        document_overrides: overrides as any,
        battery_ids: selectedBatteryIds as any,
        notes: notesEdit.trim() ? notesEdit.trim() : null,
        ...paymentFields(paymentSourceEdit, paymentSplitsEdit),
        start_date: startDate.toISOString(),
        end_date: endDate.toISOString(),
      };
      if (bikeChanged) updatePayload.bike_id = targetBikeId;
      const { error } = await supabase.from("rentals").update(updatePayload).eq("id", rental.id);
      if (error) throw error;
      if (bikeChanged) {
        // Освобождаем старый велосипед и помечаем новый как арендованный
        await supabase.from("bikes").update({ status: "available" }).eq("id", rental.bike_id);
        await supabase.from("bikes").update({ status: "rented" }).eq("id", targetBikeId);
      }
      toast.success(bikeChanged ? "Велосипед в аренде заменён" : "Договор и приложения перегенерированы");
      onDone();
    } catch (e: any) {
      toast.error(e.message ?? "Ошибка");
    } finally {
      setBusy(false);
    }
  };

  const updateBlock = (which: "contract" | "handover", id: string, value: string) => {
    const setter = which === "contract" ? setContractOv : setHandoverOv;
    setter((prev) => ({ ...prev, [id]: value }));
  };
  const resetBlock = (which: "contract" | "handover", id: string) => {
    const setter = which === "contract" ? setContractOv : setHandoverOv;
    setter((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Изменить данные договора и акта</DialogTitle></DialogHeader>
        {!loaded ? <p className="text-sm text-muted-foreground">Загрузка…</p> : (
          <div className="space-y-3 text-sm">
            <Tabs value={editorTab} onValueChange={(v) => setEditorTab(v as any)}>
              <TabsList className="grid w-full grid-cols-5">
                <TabsTrigger value="data">Данные</TabsTrigger>
                <TabsTrigger value="contract">Договор</TabsTrigger>
                <TabsTrigger value="handover">Акт</TabsTrigger>
                <TabsTrigger value="pricing">Прайс</TabsTrigger>
                <TabsTrigger value="lessor">Реквизиты</TabsTrigger>
              </TabsList>

              <TabsContent value="data" className="space-y-3 mt-3">
                <div className="grid grid-cols-2 gap-3">
                  <div><Label>№ договора</Label><Input value={contractNumber} onChange={(e) => setContractNumber(e.target.value)} /></div>
                  <div><Label>Дата и время договора</Label><Input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} /></div>
                  <div><Label htmlFor="rental-paid-edit">Оплачено, ₽</Label><Input id="rental-paid-edit" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
                  <div><Label>Залог, ₽</Label><Input type="number" value={deposit} onChange={(e) => setDeposit(e.target.value)} /></div>
                  <div><Label>Срок, дней</Label><Input type="number" value={periodDaysVal} onChange={(e) => setPeriodDaysVal(e.target.value)} /></div>
                  <div className="col-span-2"><Label>Дата и время возврата</Label><Input type="datetime-local" value={returnAt} onChange={(e) => setReturnAt(e.target.value)} /></div>
                </div>
                <div className="font-medium pt-2">Клиент</div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2"><Label>ФИО</Label><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
                  <div><Label>Дата рождения</Label><Input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} /></div>
                  <div>
                    <Label>Тип документа</Label>
                    <Select
                      value={isCustomPassport ? "other" : "Паспорт РФ"}
                      onValueChange={(v) => setPassportType(v === "other" ? "" : "Паспорт РФ")}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Паспорт РФ">Паспорт РФ</SelectItem>
                        <SelectItem value="other">Иной</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {isCustomPassport && (
                    <div className="col-span-2"><Label>Название документа</Label><Input value={passportType} onChange={(e) => setPassportType(e.target.value)} placeholder="напр., Загранпаспорт" /></div>
                  )}
                  <div><Label>{passportType || "Документ"} (серия номер)</Label><Input value={passportSn} onChange={(e) => setPassportSn(e.target.value)} /></div>
                  <div><Label>Дата выдачи</Label><Input type="date" value={passportIssuedDate} onChange={(e) => setPassportIssuedDate(e.target.value)} /></div>
                  <div className="col-span-2"><Label>Кем выдан</Label><Input value={passportIssuedBy} onChange={(e) => setPassportIssuedBy(e.target.value)} /></div>
                  <div><Label>Телефон</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
                  <div className="col-span-2"><Label>Адрес регистрации</Label><Input value={regAddress} onChange={(e) => setRegAddress(e.target.value)} /></div>
                  <div className="col-span-2"><Label>Фактический адрес</Label><Input value={actualAddress} onChange={(e) => setActualAddress(e.target.value)} /></div>
                  <div><Label>Дополнительный телефон</Label><Input value={additionalPhone} onChange={(e) => setAdditionalPhone(e.target.value)} /></div>
                  <div><Label>Имя владельца доп. телефона</Label><Input value={additionalPhoneOwner} onChange={(e) => setAdditionalPhoneOwner(e.target.value)} placeholder="напр. Жена / отец" /></div>
                </div>
                <div className="font-medium pt-2">Велосипед</div>
                {isOwner && (
                  <div>
                    <Label>Заменить велосипед в аренде</Label>
                    <Select value={currentBikeId} onValueChange={swapBikeTo}>
                      <SelectTrigger><SelectValue placeholder="Выберите велосипед" /></SelectTrigger>
                      <SelectContent>
                        {(swapBikes ?? []).map((b: any) => (
                          <SelectItem key={b.id} value={b.id}>
                            {b.model} · №{b.serial_number ?? "—"}{b.id === rental.bike_id ? " (текущий)" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div><Label htmlFor="replacement-rental-price">Стоимость аренды, ₽</Label><Input id="replacement-rental-price" type="number" min="0" step="0.01" value={rentalPriceEdit} onChange={(e) => setRentalPriceEdit(e.target.value)} /></div>
                  <div><Label>Марка, модель</Label><Input value={model} onChange={(e) => setModel(e.target.value)} /></div>
                  <div><Label>№ велосипеда</Label><Input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} /></div>
                  <div><Label>№ рамы</Label><Input value={frameNumber} onChange={(e) => setFrameNumber(e.target.value)} /></div>
                  <div><Label>№ мотора</Label><Input value={motorNumber} onChange={(e) => setMotorNumber(e.target.value)} /></div>
                  <div><Label>Цвет</Label><Input value={color} onChange={(e) => setColor(e.target.value)} /></div>
                  <div><Label>Оценочная стоимость, ₽</Label><Input type="number" value={estimatedValue} onChange={(e) => setEstimatedValue(e.target.value)} /></div>
                  <div><Label>Количество АКБ</Label><Input type="number" value={batteryCount} onChange={(e) => setBatteryCount(e.target.value)} /></div>
                  <div>
                    <Label>Тип АКБ</Label>
                    <div className="flex gap-2">
                      <Select value={batteryType} onValueChange={setBatteryType}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {(batteryTypes ?? []).map((b: any) => <SelectItem key={b.id} value={b.name}>{b.name}</SelectItem>)}
                          {!(batteryTypes ?? []).some((b: any) => b.name === batteryType) && batteryType && (
                            <SelectItem value={batteryType}>{batteryType}</SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                      <Button type="button" variant="outline" size="sm" onClick={async () => {
                        const name = prompt("Новый тип АКБ (напр., 60V21Ah)")?.trim();
                        if (!name) return;
                        const { error } = await supabase.from("battery_types").insert({ name });
                        if (error) return toast.error(error.message);
                        setBatteryType(name);
                        refetchBatteryTypes();
                      }}>+</Button>
                    </div>
                  </div>
                  <div>
                    <Label>Бренд (для Прил. №2 — прайс повреждений)</Label>
                    <Select value={bikeBrand} onValueChange={(v) => { setBikeBrand(v as any); reloadPricingForBrand(v as any); }}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Wenbox">Wenbox</SelectItem>
                        <SelectItem value="TRUCK+">TRUCK+</SelectItem>
                        <SelectItem value="H8">H8</SelectItem>
                        <SelectItem value="H10">H10</SelectItem>
<SelectItem value="Maikaolin R7">Maikaolin R7</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Выданные аккумуляторы (по номерам)</Label>
                  <div className="flex flex-wrap gap-2 p-2 border rounded-md min-h-[44px]">
                    {(editableBatteries ?? []).length === 0 && (
                      <span className="text-xs text-muted-foreground">Нет доступных аккумуляторов.</span>
                    )}
                    {(editableBatteries ?? []).filter((b: any) => !batteryType || b.type === batteryType || selectedBatteryIds.includes(b.id)).map((b: any) => {
                      const checked = selectedBatteryIds.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelectedBatteryIds((prev) => checked ? prev.filter((x) => x !== b.id) : [...prev, b.id])}
                          className={`px-2 py-1 rounded-md text-xs border ${checked ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-accent"}`}
                        >
                          №{b.number} <span className="opacity-60">· {b.type}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">Выбрано: {selectedBatteryIds.length}. Изменения сохранятся после нажатия «Сохранить».</p>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="col-span-2">
                    <Label>Способ оплаты</Label>
                    <PaymentPicker value={paymentSourceEdit} splits={paymentSplitsEdit}
                      onChange={(v, sp) => { setPaymentSourceEdit(v); setPaymentSplitsEdit(sp); }} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Заметки</Label>
                  <Textarea value={notesEdit} onChange={(e) => setNotesEdit(e.target.value)} rows={3} placeholder="Условия, особенности клиента..." />
                </div>
              </TabsContent>



              <TabsContent value="contract" className="space-y-3 mt-3">
                <p className="text-xs text-muted-foreground">Можно использовать плейсхолдеры: <code>{"{{periodDays}}"}</code>, <code>{"{{startDateTime}}"}</code>, <code>{"{{endDateTime}}"}</code>, <code>{"{{amountWords}}"}</code>, <code>{"{{depositWords}}"}</code>, <code>{"{{batteryCount}}"}</code>, <code>{"{{customer}}"}</code> и др.</p>
                <div>
                  <Label>Вступление</Label>
                  <Textarea value={introContract} onChange={(e) => setIntroContract(e.target.value)} rows={3} />
                </div>
                {contractBlocks.map((b) => {
                  const isOv = contractOv[b.id] !== undefined;
                  return (
                    <div key={b.id} className="border rounded p-2 space-y-1">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs text-muted-foreground">{b.id} {b.type === "h" ? "(заголовок)" : b.type === "ul" ? "(список, по строкам)" : ""}</Label>
                        {isOv && <Button type="button" size="sm" variant="ghost" onClick={() => resetBlock("contract", b.id)}>Сбросить</Button>}
                      </div>
                      <Textarea
                        value={contractOv[b.id] ?? b.text}
                        onChange={(e) => updateBlock("contract", b.id, e.target.value)}
                        rows={b.type === "ul" ? 6 : b.type === "h" ? 1 : 3}
                      />
                    </div>
                  );
                })}
                {extraContract.length > 0 && <div className="font-medium pt-2">Дополнительные пункты</div>}
                {extraContract.map((b, idx) => (
                  <div key={b.id} className="border rounded p-2 space-y-1 bg-muted/30">
                    <div className="flex items-center justify-between gap-2">
                      <Select
                        value={b.type}
                        onValueChange={(v) => setExtraContract((prev) => prev.map((x, i) => i === idx ? { ...x, type: v as any } : x))}
                      >
                        <SelectTrigger className="h-7 w-40 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="p">Абзац</SelectItem>
                          <SelectItem value="h">Заголовок</SelectItem>
                          <SelectItem value="ul">Список (по строкам)</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setExtraContract((prev) => prev.filter((_, i) => i !== idx))}>Удалить</Button>
                    </div>
                    <Textarea
                      value={b.text}
                      onChange={(e) => setExtraContract((prev) => prev.map((x, i) => i === idx ? { ...x, text: e.target.value } : x))}
                      rows={b.type === "ul" ? 5 : b.type === "h" ? 1 : 3}
                      placeholder="Текст пункта…"
                    />
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setExtraContract((prev) => [...prev, { id: `custom_${Date.now()}`, type: "p", text: "" }])}
                >+ Добавить пункт договора</Button>
              </TabsContent>

              <TabsContent value="handover" className="space-y-3 mt-3">
                <div>
                  <Label>Вступление</Label>
                  <Textarea value={introHandover} onChange={(e) => setIntroHandover(e.target.value)} rows={3} />
                </div>
                {handoverBlocks.map((b) => {
                  const isOv = handoverOv[b.id] !== undefined;
                  return (
                    <div key={b.id} className="border rounded p-2 space-y-1">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs text-muted-foreground">{b.id}</Label>
                        {isOv && <Button type="button" size="sm" variant="ghost" onClick={() => resetBlock("handover", b.id)}>Сбросить</Button>}
                      </div>
                      <Textarea
                        value={handoverOv[b.id] ?? b.text}
                        onChange={(e) => updateBlock("handover", b.id, e.target.value)}
                        rows={b.type === "ul" ? 4 : 2}
                      />
                    </div>
                  );
                })}
                {extraHandover.length > 0 && <div className="font-medium pt-2">Дополнительные пункты</div>}
                {extraHandover.map((b, idx) => (
                  <div key={b.id} className="border rounded p-2 space-y-1 bg-muted/30">
                    <div className="flex items-center justify-between gap-2">
                      <Select
                        value={b.type}
                        onValueChange={(v) => setExtraHandover((prev) => prev.map((x, i) => i === idx ? { ...x, type: v as any } : x))}
                      >
                        <SelectTrigger className="h-7 w-40 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="p">Абзац</SelectItem>
                          <SelectItem value="h">Заголовок</SelectItem>
                          <SelectItem value="ul">Список (по строкам)</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setExtraHandover((prev) => prev.filter((_, i) => i !== idx))}>Удалить</Button>
                    </div>
                    <Textarea
                      value={b.text}
                      onChange={(e) => setExtraHandover((prev) => prev.map((x, i) => i === idx ? { ...x, text: e.target.value } : x))}
                      rows={b.type === "ul" ? 5 : b.type === "h" ? 1 : 3}
                      placeholder="Текст пункта…"
                    />
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setExtraHandover((prev) => [...prev, { id: `custom_${Date.now()}`, type: "p", text: "" }])}
                >+ Добавить пункт акта</Button>
              </TabsContent>

              <TabsContent value="pricing" className="space-y-2 mt-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">Прайс для бренда <b>{bikeBrand}</b>. Цены — числом или текстом (например «—»).</p>
                  <Button type="button" size="sm" variant="outline" onClick={() => reloadPricingForBrand(bikeBrand)}>Сбросить к шаблону</Button>
                </div>
                <div className="space-y-1">
                  {(pricingOv ?? []).map((row, i) => (
                    <div key={i} className="grid grid-cols-[1fr_120px_auto] gap-2 items-center">
                      <Input
                        value={row.label}
                        onChange={(e) => setPricingOv((prev) => prev!.map((r, j) => j === i ? { ...r, label: e.target.value } : r))}
                      />
                      <Input
                        value={row.price}
                        onChange={(e) => setPricingOv((prev) => prev!.map((r, j) => j === i ? { ...r, price: e.target.value } : r))}
                      />
                      <Button type="button" variant="ghost" size="sm" onClick={() => setPricingOv((prev) => prev!.filter((_, j) => j !== i))}>×</Button>
                    </div>
                  ))}
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => setPricingOv((prev) => [...(prev ?? []), { label: "", price: "0" }])}>+ Добавить строку</Button>
              </TabsContent>

              <TabsContent value="lessor" className="space-y-3 mt-3">
                {lessorOv && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2"><Label>Наименование</Label><Input value={lessorOv.name} onChange={(e) => setLessorOv({ ...lessorOv, name: e.target.value })} /></div>
                    <div className="col-span-2"><Label>Адрес</Label><Input value={lessorOv.address} onChange={(e) => setLessorOv({ ...lessorOv, address: e.target.value })} /></div>
                    <div><Label>Телефон</Label><Input value={lessorOv.phone} onChange={(e) => setLessorOv({ ...lessorOv, phone: e.target.value })} /></div>
                    <div><Label>Email</Label><Input value={lessorOv.email} onChange={(e) => setLessorOv({ ...lessorOv, email: e.target.value })} /></div>
                    <div className="col-span-2"><Label>Подпись (Ф.И.О. для подписи)</Label><Input value={lessorOv.signLabel} onChange={(e) => setLessorOv({ ...lessorOv, signLabel: e.target.value })} /></div>
                  </div>
                )}
              </TabsContent>
            </Tabs>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="ghost" type="button" onClick={onClose} disabled={busy}>Отмена</Button>
              <Button type="button" onClick={submit} disabled={busy}>{busy ? "Создание…" : "Сохранить и перегенерировать"}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Info({ label, value }: { label: string; value: any }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}

function NewRentalForm({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [passportType, setPassportType] = useState<string>("Паспорт РФ");
  const [passportSn, setPassportSn] = useState("");
  const [passportIssuedBy, setPassportIssuedBy] = useState("");
  const [passportIssuedDate, setPassportIssuedDate] = useState("");
  const [regAddress, setRegAddress] = useState("");
  const [actualAddress, setActualAddress] = useState("");
  const [extraPhones, setExtraPhones] = useState<{ phone: string; owner: string }[]>([{ phone: "", owner: "" }]);
  const [leadSource, setLeadSource] = useState("");
  const [contactChannel, setContactChannel] = useState("");
  const [contactLogin, setContactLogin] = useState("");
  const [workAddress, setWorkAddress] = useState("");
  const [errors, setErrors] = useState<Set<string>>(new Set());
  const [amountTouched, setAmountTouched] = useState(false);
  const ec = (k: string) => (errors.has(k) ? "border-destructive ring-1 ring-destructive" : "");
  const [contractNumber, setContractNumber] = useState("");
  const [bikeId, setBikeId] = useState("");
  const [period, setPeriod] = useState("week_1");
  const [amount, setAmount] = useState("");
  const [deposit, setDeposit] = useState("0");
  const [notes, setNotes] = useState("");
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [bikeBrand, setBikeBrand] = useState<BikeBrand>("Wenbox");
  const [batteryCount, setBatteryCount] = useState("2");
  const [batteryType, setBatteryType] = useState<string>("60V21Ah");
  const [selectedBatteryIds, setSelectedBatteryIds] = useState<string[]>([]);
  const [isHistorical, setIsHistorical] = useState(false);
  const [historicalStillActive, setHistoricalStillActive] = useState(false);
  const [historicalStart, setHistoricalStart] = useState<string>(() => toLocalInput(new Date(Date.now() - 7 * 86400_000)));
  const [historicalEnd, setHistoricalEnd] = useState<string>(() => toLocalInput(new Date()));
  const [historicalEndTouched, setHistoricalEndTouched] = useState(false);
  const [returnAt, setReturnAt] = useState<string>("");
  const isCustomPassport = passportType !== "Паспорт РФ";

  // Для «старая аренда, ещё активна»: если пользователь не менял вручную конец, ставим start + период,
  // чтобы на дашборде она не отображалась просроченной сразу после добавления.
  useEffect(() => {
    if (!isHistorical || !historicalStillActive || historicalEndTouched) return;
    const start = new Date(historicalStart);
    if (isNaN(start.getTime())) return;
    const planned = new Date(start.getTime() + periodDays(period) * 86400_000);
    const now = new Date();
    const target = planned > now ? planned : new Date(now.getTime() + 24 * 3600_000);
    setHistoricalEnd(toLocalInput(target));
  }, [isHistorical, historicalStillActive, historicalStart, period, historicalEndTouched]);


  const { data: batteryTypes, refetch: refetchBatteryTypes } = useQuery({
    queryKey: ["battery-types"],
    queryFn: async () => (await supabase.from("battery_types").select("id,name").order("name")).data ?? [],
  });

  const { data: availableBatteries } = useQuery({
    queryKey: ["batteries-available", locationId ?? cityId],
    queryFn: async () => {
      let q = (supabase as any).from("batteries").select("id,number,type,status").eq("status", "available").order("number");
      if (locationId) q = q.eq("location_id", locationId);
      else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
      else return [];
      return (await q).data ?? [];
    },
  });

  const { data: bikes } = useQuery({
    queryKey: ["bikes-available", locationId ?? cityId],
    queryFn: async () => {
      // Показываем только реально доступные велосипеды — даже для исторических договоров.
      let q = supabase.from("bikes").select("id,model,serial_number,frame_number,motor_number,color,estimated_value,battery_count,location_id,status,price_week_1,price_week_2,price_month_1").eq("status", "available");
      if (locationId) q = q.eq("location_id", locationId);
      else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
      else return [];
      const { data, error } = await q;
      if (error) throw error;
      // Нельзя выдавать велосипед, у которого ремонт ещё не завершён
      const { data: openRepairs, error: repairError } = await supabase
        .from("repairs")
        .select("bike_id,status")
        .not("bike_id", "is", null)
        .eq("status", RENTAL_BLOCKING_REPAIR_STATUS);
      if (repairError) throw repairError;
      const blocked = new Set((openRepairs ?? []).filter((r) => repairBlocksRental(r.status)).map((r) => r.bike_id));
      // Натуральная сортировка: модель -> серийный номер (1, 2, 10, а не 1, 10, 2)
      return (data ?? []).filter((b: any) => !blocked.has(b.id)).slice().sort((a: any, b: any) => {
        const m = String(a.model ?? "").localeCompare(String(b.model ?? ""), "ru", { numeric: true, sensitivity: "base" });
        if (m !== 0) return m;
        return String(a.serial_number ?? "").localeCompare(String(b.serial_number ?? ""), "ru", { numeric: true, sensitivity: "base" });
      });
    },
  });

  const { data: customers } = useQuery({
    queryKey: ["customers-list", cityId],
    queryFn: async () => (await supabase.from("customers").select("id,full_name,phone,birth_date,passport_type,passport_series_number,passport_issued_by,passport_issued_date,registration_address,actual_address,additional_phone,additional_phone_owner,lead_source,contact_channel,contact_login,work_address,extra_phones").eq("city_id", cityId ?? "").order("full_name")).data ?? [],
  });

  // Автоподстановка стоимости периода в «Оплачено» (можно изменить вручную)
  useEffect(() => {
    if (amountTouched) return;
    const b: any = (bikes ?? []).find((x: any) => x.id === bikeId);
    if (!b) return;
    const price = period === "week_1" ? b.price_week_1 : period === "week_2" ? b.price_week_2 : b.price_month_1;
    if (price != null) setAmount(String(Number(price) || 0));
  }, [bikeId, period, bikes, amountTouched]);

  // Автонумерация: следующий номер договора считаем отдельно по каждому пункту проката
  useEffect(() => {
    if (contractNumber) return;
    let cancelled = false;
    (async () => {
      let q = supabase
        .from("rentals")
        .select("contract_number, bikes!inner(location_id)")
        .not("contract_number", "is", null)
        .order("created_at", { ascending: false })
        .limit(200);
      if (locationId) q = q.eq("bikes.location_id", locationId);
      const { data } = await q;

      if (cancelled || !data) return;
      let maxNum = 0;
      let prefix = "";
      let pad = 0;
      for (const row of data as any[]) {
        const s = String(row.contract_number ?? "").trim();
        const m = s.match(/^(.*?)(\d+)$/);
        if (!m) continue;
        const n = parseInt(m[2], 10);
        if (!Number.isFinite(n)) continue;
        if (n > maxNum) {
          maxNum = n;
          prefix = m[1];
          pad = m[2].length;
        }
      }
      const next = maxNum > 0
        ? `${prefix}${String(maxNum + 1).padStart(pad, "0")}`
        : "1";
      if (!cancelled) setContractNumber(next);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationId]);



  // авто-подставка существующего клиента по телефону
  useEffect(() => {
    if (!customerPhone || !customers) return;
    const found = customers.find((c: any) => (c.phone ?? "").replace(/\D/g, "") === customerPhone.replace(/\D/g, ""));
    if (found) {
      if (!customerName) setCustomerName(found.full_name);
      if (!birthDate && found.birth_date) setBirthDate(found.birth_date);
      if (found.passport_type) setPassportType(found.passport_type);
      if (!passportSn && found.passport_series_number) setPassportSn(found.passport_series_number);
      if (!passportIssuedBy && found.passport_issued_by) setPassportIssuedBy(found.passport_issued_by);
      if (!passportIssuedDate && found.passport_issued_date) setPassportIssuedDate(found.passport_issued_date);
      if (!regAddress && found.registration_address) setRegAddress(found.registration_address);
      if (!actualAddress && found.actual_address) setActualAddress(found.actual_address);
      const fx: any = found;
      const list = Array.isArray(fx.extra_phones) && fx.extra_phones.length ? fx.extra_phones
        : fx.additional_phone ? [{ phone: fx.additional_phone, owner: fx.additional_phone_owner ?? "" }] : [];
      if (list.length && !extraPhones.some((x) => x.phone)) setExtraPhones(list.map((x: any) => ({ phone: x.phone ?? "", owner: x.owner ?? "" })));
      if (!leadSource && fx.lead_source) setLeadSource(fx.lead_source);
      if (!contactChannel && fx.contact_channel) setContactChannel(fx.contact_channel);
      if (!contactLogin && fx.contact_login) setContactLogin(fx.contact_login);
      if (!workAddress && fx.work_address) setWorkAddress(fx.work_address);
    }
  }, [customerPhone, customers]);

  // авто-определение бренда по выбранному велосипеду
  useEffect(() => {
    const bike = (bikes ?? []).find((b: any) => b.id === bikeId);
    if (!bike) return;
    (async () => {
      const { detectBikeBrand } = await import("@/lib/contract-pdf");
      setBikeBrand(detectBikeBrand(bike.model));
    })();
  }, [bikeId, bikes]);

  const generateAndAttachDocuments = async (rentalId: string, existingDocs: DocItem[], contractData: any, brand: BikeBrand, overrides?: any) => {
    const { buildContractPdfBlob, buildHandoverPdfBlob, buildDamagePricingPdfBlob } = await import("@/lib/contract-pdf");
    const [contractBlob, handoverBlob, pricingBlob] = await Promise.all([
      buildContractPdfBlob(contractData, overrides),
      buildHandoverPdfBlob(contractData, overrides),
      buildDamagePricingPdfBlob(contractData, brand, overrides),
    ]);

    const stamp = Date.now();
    const safeNumber = String(contractData.contractNumber || stamp).replace(/[^a-zA-Zа-яА-Я0-9_-]/g, "_");
    const generatedDocs: DocItem[] = [
      { name: `Договор_${safeNumber}.pdf`, path: `rentals/${rentalId}/contract-${stamp}.pdf` },
      { name: `Акт_приёма-передачи_${safeNumber}.pdf`, path: `rentals/${rentalId}/handover-${stamp}.pdf` },
      { name: `Приложение2_Прайс_${brand}_${safeNumber}.pdf`, path: `rentals/${rentalId}/pricing-${stamp}.pdf` },
    ];

    const uploads = [
      supabase.storage.from("rental-docs").upload(generatedDocs[0].path, contractBlob, { contentType: "application/pdf", upsert: true }),
      supabase.storage.from("rental-docs").upload(generatedDocs[1].path, handoverBlob, { contentType: "application/pdf", upsert: true }),
      supabase.storage.from("rental-docs").upload(generatedDocs[2].path, pricingBlob, { contentType: "application/pdf", upsert: true }),
    ];
    const results = await Promise.all(uploads);
    const uploadError = results.find((r) => r.error)?.error;
    if (uploadError) throw uploadError;

    const { error: updateError } = await supabase
      .from("rentals")
      .update({ documents: [...existingDocs, ...generatedDocs] as any })
      .eq("id", rentalId);
    if (updateError) throw updateError;

    qc.invalidateQueries({ queryKey: ["rentals"] });
    qc.invalidateQueries({ queryKey: ["rental-doc-urls", rentalId] });
    toast.success("PDF договор и акт добавлены во вложения аренды");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const req: Record<string, string> = {
      contractNumber, customerName, birthDate, passportSn, passportIssuedBy, passportIssuedDate,
      regAddress, actualAddress, customerPhone, leadSource, contactChannel, contactLogin, workAddress, bikeId, amount,
    };
    const missing = new Set(Object.entries(req).filter(([, v]) => !String(v ?? "").trim()).map(([k]) => k));
    setErrors(missing);
    if (missing.size) { toast.error("Заполните все обязательные поля (выделены красным)"); return; }
    setBusy(true);
    try {
      const phonesClean = extraPhones.map((x) => ({ phone: normalizePhone(x.phone), owner: x.owner.trim() })).filter((x) => x.phone);
      const customerPayload: any = {
        full_name: customerName,
        phone: normalizePhone(customerPhone),
        birth_date: birthDate || null,
        passport_type: passportType || "Паспорт РФ",
        passport_series_number: passportSn || null,
        passport_issued_by: passportIssuedBy || null,
        passport_issued_date: passportIssuedDate || null,
        registration_address: regAddress || null,
        actual_address: actualAddress || null,
        additional_phone: phonesClean[0]?.phone ?? null,
        additional_phone_owner: phonesClean[0]?.owner || null,
        extra_phones: phonesClean,
        lead_source: leadSource || null,
        contact_channel: contactChannel || null,
        contact_login: contactLogin.trim() || null,
        work_address: workAddress.trim() || null,
        city_id: cityId,
      };
      const { data: openRepair, error: repairError } = await supabase
        .from("repairs")
        .select("id,repair_number")
        .eq("bike_id", bikeId)
        .eq("status", RENTAL_BLOCKING_REPAIR_STATUS)
        .limit(1);
      if (repairError) throw repairError;
      if ((openRepair ?? []).length > 0) {
        const num = (openRepair as any[])[0]?.repair_number;
        throw new Error(`Велосипед на ремонте${num ? ` (${num})` : ""} — выдача запрещена, пока ремонт не завершён`);
      }

      let customerId: string | null = null;
      if (customerPhone) {
        const found = (customers ?? []).find((c: any) => (c.phone ?? "").replace(/\D/g, "") === customerPhone.replace(/\D/g, ""));
        if (found) customerId = found.id;
      }
      if (!customerId) {
        const { data: c, error: cErr } = await supabase
          .from("customers").insert(customerPayload).select().single();
        if (cErr) throw cErr;
        customerId = c.id;
      } else {
        await supabase.from("customers").update(customerPayload).eq("id", customerId);
      }

      const bike = (bikes ?? []).find((b: any) => b.id === bikeId);
      const startDate = isHistorical ? new Date(historicalStart) : new Date();
      const endDate = isHistorical
        ? new Date(historicalEnd)
        : (returnAt
            ? new Date(returnAt)
            : new Date(startDate.getTime() + periodDays(period) * 86400_000));

      if (isHistorical && endDate < startDate) {
        throw new Error("Дата окончания должна быть позже даты начала");
      }

      const { cityNameById } = await import("@/lib/contract-templates");
      const city = await cityNameById(cityId);
      const contractData = {
        contractNumber: contractNumber || "—",
        date: startDate,
        city,
        customer: customerPayload,
        bike: {
          model: bike?.model ?? "",
          serial_number: bike?.serial_number,
          frame_number: bike?.frame_number,
          motor_number: bike?.motor_number,
          color: bike?.color,
          estimated_value: bike?.estimated_value,
          battery_count: rentalBatteryCount(selectedBatteryIds, batteryCount),
          battery_type: batteryType || "60V21Ah",
          battery_numbers: (availableBatteries ?? [])
            .filter((b: any) => selectedBatteryIds.includes(b.id))
            .map((b: any) => b.number),
        },
        periodDays: isHistorical
          ? Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / 86400_000))
          : periodDays(period),
        startDate,
        endDate,
        amount: Number(amount) || 0,
        deposit: Number(deposit) || 0,
      };

      const selectedNumbers = (availableBatteries ?? [])
        .filter((b: any) => selectedBatteryIds.includes(b.id))
        .map((b: any) => b.number);
      // Шаблон договора конкретного пункта проката (данные арендодателя, изменённые и новые пункты)
      const { overridesForLocation } = await import("@/lib/contract-templates");
      const tplOverrides = await overridesForLocation(bike?.location_id ?? locationId);
      const overridesObj = {
        ...tplOverrides,
        bikeBatteryCount: rentalBatteryCount(selectedBatteryIds, batteryCount),
        bikeBatteryType: batteryType || "60V21Ah",
        bikeBatteryNumbers: selectedNumbers,
      };

      const insertPayload: any = {
        bike_id: bikeId, customer_id: customerId, period: period as any,
        start_date: startDate.toISOString(),
        end_date: endDate.toISOString(),
        amount_paid: Number(amount) || 0,
        contract_number: contractNumber || null,
        payment_source: isHistorical ? "cash" : null,
        deposit: Number(deposit) || 0,
        notes: notes || null,
        documents: docs as any,
        document_overrides: overridesObj as any,
        battery_ids: (isHistorical && !historicalStillActive) ? [] : (selectedBatteryIds as any),
      };
      if (isHistorical && !historicalStillActive) {
        insertPayload.status = "returned";
        insertPayload.archived = true;
        insertPayload.returned_at = endDate.toISOString();
        insertPayload.deposit_returned = Number(deposit) || 0;
      } else if (isHistorical && historicalStillActive) {
        insertPayload.status = "active";
      } else {
        // Договор сформирован, ждёт оплаты и выдачи велосипеда
        insertPayload.status = "pending";
      }

      const { data: rental, error: rErr } = await supabase.from("rentals").insert(insertPayload).select("id").single();
      if (rErr) throw rErr;

      if (isHistorical && !historicalStillActive) {
        toast.success("Старая аренда добавлена в архив");
        setBusy(false);
        onDone();
        return;
      }

      const { error: bikeErr } = await supabase.from("bikes").update({ status: "rented" }).eq("id", bikeId);
      if (bikeErr) throw bikeErr;

      try {
        await generateAndAttachDocuments(rental.id, docs, contractData, bikeBrand, overridesObj);
        toast.success("Договор сформирован — выдайте велосипед во вкладке «В процессе»");
      } catch (pdfErr: any) {
        console.error("PDF generation failed", pdfErr);
        toast.error("Аренда создана, но PDF не сформированы: " + (pdfErr?.message ?? String(pdfErr)));
      }
      setBusy(false);
      onDone();
      return;
    } catch (err: any) {
      console.error(err);
      toast.error(err.message ?? String(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="flex items-center gap-2 p-2 rounded-md border bg-muted/40 cursor-pointer">
        <input type="checkbox" checked={isHistorical} onChange={(e) => setIsHistorical(e.target.checked)} />
        <span className="text-sm">Старая аренда (уже закончилась) — добавить задним числом в архив</span>
      </label>
      {isHistorical && (
        <>
          <label className="flex items-center gap-2 p-2 rounded-md border bg-muted/30 cursor-pointer">
            <input type="checkbox" checked={historicalStillActive} onChange={(e) => setHistoricalStillActive(e.target.checked)} />
            <span className="text-sm">Аренда ещё активна — клиент взял давно и продолжает арендовать (добавить в активные)</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Дата и время начала</Label><Input type="datetime-local" value={historicalStart} onChange={(e) => setHistoricalStart(e.target.value)} required /></div>
            <div className="space-y-2"><Label>{historicalStillActive ? "Плановая дата и время окончания" : "Дата и время окончания"}</Label><Input type="datetime-local" value={historicalEnd} onChange={(e) => { setHistoricalEnd(e.target.value); setHistoricalEndTouched(true); }} required /></div>
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>№ договора</Label><Input className={ec("contractNumber")} value={contractNumber} onChange={(e) => setContractNumber(e.target.value)} placeholder="например, 2026-001" /></div>
        <div className="space-y-2">
          <Label>Тип документа</Label>
          <Select
            value={isCustomPassport ? "other" : "Паспорт РФ"}
            onValueChange={(v) => setPassportType(v === "other" ? "" : "Паспорт РФ")}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Паспорт РФ">Паспорт РФ</SelectItem>
              <SelectItem value="other">Иной</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {isCustomPassport && (
        <div className="space-y-2"><Label>Название документа</Label><Input value={passportType} onChange={(e) => setPassportType(e.target.value)} placeholder="напр., Загранпаспорт, водит. удостоверение" /></div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>ФИО клиента</Label><Input className={ec("customerName")} value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></div>
        <div className="space-y-2"><Label>Дата рождения</Label><Input className={ec("birthDate")} type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>{passportType || "Документ"} (серия и номер)</Label><Input className={ec("passportSn")} value={passportSn} onChange={(e) => setPassportSn(e.target.value)} placeholder="0000 000000" /></div>
        <div className="space-y-2"><Label>Кем выдан</Label><Input className={ec("passportIssuedBy")} value={passportIssuedBy} onChange={(e) => setPassportIssuedBy(e.target.value)} placeholder="Кем выдан" /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Когда выдан</Label><Input className={ec("passportIssuedDate")} type="date" value={passportIssuedDate} onChange={(e) => setPassportIssuedDate(e.target.value)} /></div>
        <div className="space-y-2"><Label>Адрес регистрации</Label><Input className={ec("regAddress")} value={regAddress} onChange={(e) => setRegAddress(e.target.value)} placeholder="г. ..., ул. ..." /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Фактический адрес проживания</Label><Input className={ec("actualAddress")} value={actualAddress} onChange={(e) => setActualAddress(e.target.value)} placeholder="г. ..., ул. ..." /></div>
        <div className="space-y-2"><Label>Телефон клиента</Label><Input className={ec("customerPhone")} value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="+7..." /></div>
      </div>
      <div className="space-y-2">
        <Label>Доп. телефоны</Label>
        {extraPhones.map((x, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
            <Input value={x.phone} onChange={(e) => setExtraPhones((p) => p.map((y, j) => j === i ? { ...y, phone: e.target.value } : y))} placeholder="+7..." />
            <Input value={x.owner} onChange={(e) => setExtraPhones((p) => p.map((y, j) => j === i ? { ...y, owner: e.target.value } : y))} placeholder="Имя / владелец (жена, отец…)" />
            <Button type="button" variant="ghost" size="icon" onClick={() => setExtraPhones((p) => p.length > 1 ? p.filter((_, j) => j !== i) : [{ phone: "", owner: "" }])}><X className="h-4 w-4" /></Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => setExtraPhones((p) => [...p, { phone: "", owner: "" }])}><Plus className="h-3.5 w-3.5 mr-1" />Добавить доп. телефон</Button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label>Откуда пришёл клиент</Label>
          <Select value={leadSource} onValueChange={setLeadSource}>
            <SelectTrigger className={ec("leadSource")}><SelectValue placeholder="Выберите" /></SelectTrigger>
            <SelectContent>
              {["Авито", "Яндекс Про", "Сарафанное радио", "Яндекс карты", "Вернулся с прошлых аренд"].map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2"><Label>Работа (даркстор, адрес)</Label><Input className={ec("workAddress")} value={workAddress} onChange={(e) => setWorkAddress(e.target.value)} placeholder="напр. Самокат, ул. Люблинская, 10" /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label>Канал связи</Label>
          <Select value={contactChannel} onValueChange={setContactChannel}>
            <SelectTrigger className={ec("contactChannel")}><SelectValue placeholder="Выберите" /></SelectTrigger>
            <SelectContent>
              {["Телеграм", "Вотсап", "Макс", "СМС"].map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2"><Label>Логин / номер в мессенджере</Label><Input className={ec("contactLogin")} value={contactLogin} onChange={(e) => setContactLogin(e.target.value)} placeholder="@login" /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label>Велосипед</Label>
          <Select value={bikeId} onValueChange={setBikeId}>
            <SelectTrigger className={ec("bikeId")}><SelectValue placeholder="Выберите велосипед" /></SelectTrigger>
            <SelectContent>
              {(bikes ?? []).map((b: any) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.model} · №{b.serial_number ?? "—"}{b.frame_number ? ` · рама ${b.frame_number}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Модель (для Прил. №2 — прайс повреждений)</Label>
          <Select value={bikeBrand} onValueChange={(v) => setBikeBrand(v as any)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Wenbox">Wenbox</SelectItem>
              <SelectItem value="TRUCK+">TRUCK+</SelectItem>
              <SelectItem value="H8">H8</SelectItem>
              <SelectItem value="H10">H10</SelectItem>
<SelectItem value="Maikaolin R7">Maikaolin R7</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-2">
          <Label>Период</Label>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="week_1">1 неделя</SelectItem>
              <SelectItem value="week_2">2 недели</SelectItem>
              <SelectItem value="month_1">1 месяц</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2"><Label>Оплачено, ₽</Label><Input className={ec("amount")} type="number" value={amount} onChange={(e) => { setAmount(e.target.value); setAmountTouched(true); }} /></div>
        <div className="space-y-2"><Label>Залог, ₽</Label><Input type="number" value={deposit} onChange={(e) => setDeposit(e.target.value)} /></div>
      </div>
      {!isHistorical && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label>Дата и время возврата (точное, перекрывает период)</Label>
            <div className="flex gap-2">
              <Input type="datetime-local" value={returnAt} onChange={(e) => setReturnAt(e.target.value)} />
              {returnAt && <Button type="button" variant="outline" size="sm" onClick={() => setReturnAt("")}>Сбросить</Button>}
            </div>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Кол-во АКБ в комплекте</Label><Input type="number" min="0" value={batteryCount} onChange={(e) => setBatteryCount(e.target.value)} /></div>
        <div className="space-y-2">
          <Label>Тип АКБ</Label>
          <div className="flex gap-2">
            <Select value={batteryType} onValueChange={setBatteryType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(batteryTypes ?? []).map((b: any) => <SelectItem key={b.id} value={b.name}>{b.name}</SelectItem>)}
                {!(batteryTypes ?? []).some((b: any) => b.name === batteryType) && batteryType && (
                  <SelectItem value={batteryType}>{batteryType}</SelectItem>
                )}
              </SelectContent>
            </Select>

          </div>
        </div>
      </div>
      <div className="space-y-2">
        <Label>Выдаваемые аккумуляторы (по номерам)</Label>
        <div className="flex flex-wrap gap-2 p-2 border rounded-md min-h-[44px]">
          {(availableBatteries ?? []).length === 0 && (
            <span className="text-xs text-muted-foreground">Нет доступных аккумуляторов. Добавьте их в разделе «Аккумуляторы».</span>
          )}
          {(availableBatteries ?? []).filter((b: any) => !batteryType || b.type === batteryType || selectedBatteryIds.includes(b.id)).map((b: any) => {
            const checked = selectedBatteryIds.includes(b.id);
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBatteryIds((prev) => checked ? prev.filter((x) => x !== b.id) : [...prev, b.id])}
                className={`px-2 py-1 rounded-md text-xs border ${checked ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-accent"}`}
              >
                №{b.number} <span className="opacity-60">· {b.type}</span>
              </button>
            );
          })}
        </div>
        {selectedBatteryIds.length > 0 && (
          <p className="text-xs text-muted-foreground">Выбрано: {selectedBatteryIds.length}. Эти номера попадут в договор и закрепятся за арендой.</p>
        )}
      </div>
      <div className="space-y-2"><Label>Заметки</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Условия, особенности клиента..." /></div>
      <div className="space-y-2">
        <Label>Документы (паспорт, договор)</Label>
        <DocsUpload value={docs} onChange={setDocs} folder="rentals" />
      </div>
      <Button type="submit" disabled={busy} className="w-full">{busy ? "..." : isHistorical ? "Добавить аренду" : "Сформировать договор"}</Button>
    </form>
  );
}

const BIKE_STATUS_LABEL: Record<string, string> = { available: "Свободен", rented: "В аренде", repair: "В ремонте", written_off: "Списан" };

function BikeCardDialog({ bikeId, onClose }: { bikeId: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: bike } = useQuery({
    queryKey: ["bike-card", bikeId],
    enabled: !!bikeId,
    queryFn: async () => {
      const { data, error } = await supabase.from("bikes").select("*").eq("id", bikeId!).maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });
  useEffect(() => { setNotes(bike?.notes ?? ""); }, [bike?.id, bike?.notes]);
  if (!bikeId) return null;
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from("bikes").update({ notes: notes.trim() || null }).eq("id", bikeId);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Заметка сохранена");
    qc.invalidateQueries({ queryKey: ["bike-card", bikeId] });
    qc.invalidateQueries({ queryKey: ["bikes"] });
  };
  const row = (l: string, v: any) => (
    <div><div className="text-xs text-muted-foreground">{l}</div><div className="font-medium">{v || "—"}</div></div>
  );
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Велосипед {bike?.model ?? ""} {bike?.serial_number ? `№${bike.serial_number}` : ""}</DialogTitle></DialogHeader>
        {!bike ? <p className="text-sm text-muted-foreground">Загрузка…</p> : (
          <div className="space-y-4 text-sm">
            {bike.image_url && <img src={bike.image_url} alt={bike.model} className="w-full max-h-56 object-contain rounded border" />}
            <div className="grid grid-cols-2 gap-3">
              {row("Модель", bike.model)}
              {row("Номер", bike.serial_number)}
              {row("Статус", BIKE_STATUS_LABEL[bike.status] ?? bike.status)}
              {row("Цвет", bike.color)}
              {row("Номер рамы", bike.frame_number)}
              {row("Номер мотора", bike.motor_number)}
              {row("IoT-модуль", bike.iot_module)}
              {row("Заметка о ремонте", bike.repair_note)}
            </div>
            <div className="space-y-2">
              <div className="text-xs text-muted-foreground">Заметки по велосипеду</div>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder="Добавьте заметку…" />
              <Button onClick={save} disabled={busy} className="w-full">{busy ? "Сохранение…" : "Сохранить заметку"}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
