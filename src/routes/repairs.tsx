import { PaymentPicker } from "@/components/payment-picker";
import { cleanSplits, paymentFields, paymentLabelOf, type PaymentSplit } from "@/lib/finance";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtMoney, fmtDate, maskPhone } from "@/lib/format";
import { Plus, Check, Trash2, Wallet, Pencil, X, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/repairs")({
  head: () => ({ meta: [
    { title: "Ремонты — Велдос" },
    { name: "description", content: "Ремонты велосипедов Велдос: работы, запчасти, оплата и выдача клиентам." },
    { property: "og:title", content: "Ремонты — Велдос" },
    { property: "og:description", content: "Работы мастеров, запчасти и расчёты по ремонтам велосипедов Велдос." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppShell><RepairsPage /></AppShell>,
});

const computeTotal = (r: any) => {
  if (r.total_override != null) return Number(r.total_override);
  const sub = Number(r.parts_cost || 0) + Number(r.labor_cost || 0);
  const disc = Number(r.discount || 0);
  return Math.max(0, sub * (1 - disc / 100));
};

function matchTab(r: any, t: string) {
  if (t === "all") return true;
  if (t === "in_progress") return r.status === "in_progress";
  if (t === "completed") return r.status === "completed";
  if (t === "paid") return r.status === "paid_out" && !r.is_debt;
  return r.status === "paid_out" && !!r.is_debt;
}

function statusBadge(r: any) {
  const s = r.status;
  if (s === "paid_out" && r.is_debt) return <Badge variant="destructive">Выдан (долг)</Badge>;
  if (s === "paid_out") return <Badge variant="secondary" className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100">Оплачено, выдано</Badge>;
  if (s === "completed") return <Badge variant="secondary">Готово</Badge>;
  if (s === "in_progress" && r.master_id) return <Badge className="bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100">В работе</Badge>;
  return null;
}

function paymentLabel(src: string | null | undefined) {
  if (src === "qr") return "QR";
  if (src === "card") return "Банковская карта";
  if (src === "yandex_pro") return "Яндекс.Про";
  if (src === "cash") return "Наличные";
  return "—";
}

function RepairsPage() {
  const qc = useQueryClient();
  const { user, isOwner, isManager, isMaster } = useAuth();
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const canCreate = isOwner || isManager || isMaster;
  const canCloseFinancials = isOwner || isManager;
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [search, setSearch] = useState("");
  const [masterTab, setMasterTab] = useState<"all" | "mine">("all");
  const [statusTab, setStatusTab] = useState<"all" | "in_progress" | "completed" | "paid" | "debt">("in_progress");
  const [details, setDetails] = useState<any | null>(null);
  const [pageSelection, setPageSelection] = useState({ key: "", page: 0 });
  const tableAreaRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  useEffect(() => {
    const area = tableAreaRef.current;
    const table = tableRef.current;
    if (!area || !table) return;

    let frame = 0;
    const fitTable = () => {
      const width = area.clientWidth;
      if (!width) return;
      // Keep the same columns, wrapping and controls; only change their scale.
      const mobileBar = document.querySelector<HTMLElement>("main")?.previousElementSibling;
      const bottomInset = mobileBar instanceof HTMLElement && getComputedStyle(mobileBar).position === "fixed"
        ? mobileBar.getBoundingClientRect().height + 76
        : 84;
      const top = area.getBoundingClientRect().top;
      const height = Math.max(1, window.innerHeight - Math.max(0, top) - bottomInset);
      table.style.zoom = "1";
      let scale = 0.001;
      let upperScale = Math.min(1, width / 1440);
      for (let pass = 0; pass < 12; pass += 1) {
        const candidate = (scale + upperScale) / 2;
        table.style.width = `${width / candidate}px`;
        table.style.zoom = String(candidate);
        const bounds = table.getBoundingClientRect();
        if (bounds.height <= height && bounds.width <= width + 0.5) {
          scale = candidate;
        } else {
          upperScale = candidate;
        }
      }
      table.style.width = `${width / scale}px`;
      table.style.zoom = String(scale);
    };
    const queueFit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fitTable);
    };
    let lastWidth = area.clientWidth;
    const observer = new ResizeObserver(() => {
      if (area.clientWidth === lastWidth) return;
      lastWidth = area.clientWidth;
      queueFit();
    });
    observer.observe(area);
    const contentObserver = new MutationObserver(queueFit);
    contentObserver.observe(table, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", queueFit);
    fitTable();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      contentObserver.disconnect();
      window.removeEventListener("resize", queueFit);
    };
  }, []);

  const { data: repairs } = useQuery({
    queryKey: ["repairs", isMaster ? `master-${locations.map((l) => l.id).join(",")}` : (locationId ?? cityId), isMaster ? "" : cityLocationIds.join(",")],
    queryFn: async () => {
      let q = supabase
        .from("repairs" as any)
        .select("*, bike:bikes(model,serial_number,frame_number,motor_number,location_id), customer:customers(full_name,phone)")
        .order("created_at", { ascending: false });

      if (isMaster) {
        const ids = locations.map((l) => l.id);
        if (ids.length > 0) q = q.or(`location_id.is.null,location_id.in.(${ids.join(",")})`);
      } else {
        if (locationId) q = q.eq("location_id", locationId);
        else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
        else return [];
      }
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });

  const filteredRepairs = (repairs ?? []).filter((r: any) => {
    if (!matchTab(r, statusTab)) return false;
    if (isMaster && !isOwner && !isManager && masterTab === "mine" && r.master_id !== user?.id) return false;
    const s = search.trim().toLowerCase();
    if (!s) return true;
    return [
      r.repair_number, String(r.repair_number ?? "").replace(/^РМ-/i, ""),
      r.bike?.serial_number, r.bike?.model, r.bike_label, r.customer?.full_name,
      r.customer_phone, r.customer?.phone, r.description,
    ].some((value) => String(value ?? "").toLowerCase().includes(s));
  });
  const pageSize = 5;
  const pageKey = [locationId, cityId, statusTab, masterTab, search].join("|");
  const pageCount = Math.max(1, Math.ceil(filteredRepairs.length / pageSize));
  const currentPage = Math.min(pageSelection.key === pageKey ? pageSelection.page : 0, pageCount - 1);
  const pageRepairs = filteredRepairs.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  const claim = async (id: string) => {
    const { error } = await supabase.rpc("claim_repair", { _repair_id: id });
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["repairs"] });
    toast.success("Взято в работу");
  };

  const release = async (id: string) => {
    const { error } = await supabase.rpc("release_repair" as any, { _repair_id: id });
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["repairs"] });
    toast.success("Возвращено в общий список");
  };


  const { data: mastersList } = useQuery({
    queryKey: ["masters-map"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_masters");
      if (error) throw error;
      return data as { id: string; full_name: string | null }[];
    },
  });
  const masterById = useMemo(() => {
    const m = new Map<string, string>();
    (mastersList ?? []).forEach((x) => m.set(x.id, x.full_name ?? "Мастер"));
    return m;
  }, [mastersList]);

  const locById = useMemo(() => {
    const m = new Map<string, any>();
    locations.forEach((l) => m.set(l.id, l));
    return m;
  }, [locations]);

  const markDebtPaid = async (r: any) => {
    if (!confirm("Долг по ремонту оплачен?")) return;
    const { error } = await supabase.from("repairs").update({ is_debt: false, debt_paid_at: new Date().toISOString() } as any).eq("id", r.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["repairs"] });
    toast.success("Долг оплачен");
  };

  const setStatus = async (r: any, status: "completed" | "paid_out", debt = false) => {
    const patch: any = { status };
    if (status === "paid_out") patch.is_debt = debt;
    if (status === "completed") patch.completed_at = new Date().toISOString();
    if (isMaster && !r.master_id && user?.id) patch.master_id = user.id;
    const { error } = await supabase.from("repairs").update(patch).eq("id", r.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["repairs"] });
    qc.invalidateQueries({ queryKey: ["bikes"] });
    qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    toast.success(status === "paid_out" ? (debt ? "Выдан в долг" : "Оплачено и выдано") : "Готово");
  };

  const remove = async (id: string) => {
    if (!confirm("Удалить запись о ремонте?")) return;
    const { error } = await supabase.from("repairs").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["repairs"] });
    toast.success("Удалено");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Ремонты</h1>
          <p className="text-muted-foreground mt-1">Учёт работ мастеров</p>
        </div>
        {canCreate && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" /> Новый ремонт</Button></DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Новая работа</DialogTitle></DialogHeader>
              <NewRepairForm onDone={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["repairs"] }); }} />
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="inline-flex rounded-md border p-1 bg-muted/30">
        {([["all","Все"],["in_progress","В работе"],["completed","Готов"],["paid","Оплачен (выдан)"],["debt","Выдан (долг)"]] as const).map(([k,l]) => (
          <button key={k} type="button" onClick={() => setStatusTab(k)}
            className={`px-3 py-1.5 text-sm rounded ${statusTab === k ? "bg-background shadow-sm" : "text-muted-foreground"}`}>
            {l}{k === "debt" ? ` (${(repairs ?? []).filter((r: any) => r.status === "paid_out" && r.is_debt).length})` : ""}
          </button>
        ))}
      </div>

      {isMaster && (
        <div className="inline-flex rounded-md border p-1 bg-muted/30">
          <button
            type="button"
            onClick={() => setMasterTab("all")}
            className={`px-3 py-1.5 text-sm rounded ${masterTab === "all" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
          >
            Все ремонты
          </button>
          <button
            type="button"
            onClick={() => setMasterTab("mine")}
            className={`px-3 py-1.5 text-sm rounded ${masterTab === "mine" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
          >
            Мои ремонты
          </button>
        </div>
      )}

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск по № ремонта, велосипеду, клиенту, телефону, описанию…" className="pl-9" />
        {search && (
          <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <Card>
        <CardContent ref={tableAreaRef} className="p-0 [&>div]:overflow-visible">
          <Table ref={tableRef}>
            <TableHeader><TableRow>
              <TableHead>№</TableHead>
              <TableHead>Даты</TableHead>
              <TableHead>Велосипед / клиент</TableHead>
              <TableHead>Телефон</TableHead>
              <TableHead>Описание</TableHead>
              <TableHead>Детали</TableHead>
              <TableHead>Работа</TableHead>
              <TableHead>Скидка</TableHead>
              <TableHead>Итого</TableHead>
              <TableHead>Оплата</TableHead>
              {isOwner && <TableHead>Пункт</TableHead>}
              <TableHead>Мастер</TableHead>
              <TableHead>Статус</TableHead>
              <TableHead className="sticky right-0 bg-background"></TableHead>
            </TableRow></TableHeader>

            <TableBody>
              {pageRepairs.map((r: any) => {
                const locId = r.location_id ?? r.bike?.location_id ?? null;
                const loc = locId ? locById.get(locId) : null;
                const masterOnly = !isOwner;
                return (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">{r.repair_number ?? "—"}</TableCell>
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                    <div>Приём: {fmtDate(r.created_at)}</div>
                    {r.completed_at && <div>Готов: {fmtDate(r.completed_at)}</div>}
                    {r.paid_out_at && <div>Выдан: {fmtDate(r.paid_out_at)}</div>}
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">
                      {r.bike?.model ?? r.bike_label ?? "Внешний"}
                      {r.bike?.serial_number ? ` · №${r.bike.serial_number}` : ""}
                    </div>
                    <div className="text-xs text-muted-foreground">{r.customer?.full_name ?? ""}</div>
                  </TableCell>
                  <TableCell className="text-sm">{r.customer_phone ?? r.customer?.phone ?? "—"}</TableCell>

                  <TableCell className="max-w-[260px] text-sm">
                    <div>{r.description}</div>
                    {r.master_note && (
                      <div className="mt-1 text-xs rounded border border-primary/30 bg-primary/5 px-2 py-1 text-foreground">
                        <span className="font-medium">Что сделано:</span> {r.master_note}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>{fmtMoney(r.parts_cost)}</TableCell>
                  <TableCell>{fmtMoney(r.labor_cost)}</TableCell>
                  <TableCell>{Number(r.discount) > 0 ? `${r.discount}%` : "—"}</TableCell>
                  <TableCell className="font-semibold">{fmtMoney(computeTotal(r))}</TableCell>
                  <TableCell className="text-sm">{paymentLabelOf(r.payment_source, r.payment_splits)}</TableCell>
                  {!masterOnly && <TableCell className="text-sm">{loc ? loc.name : "—"}</TableCell>}
                  <TableCell className="text-sm">{r.master_id ? (masterById.get(r.master_id) ?? "—") : <span className="text-muted-foreground">не назначен</span>}</TableCell>
                  <TableCell>{statusBadge(r)}</TableCell>
                  <TableCell className="space-x-1 whitespace-nowrap sticky right-0 bg-background shadow-[-6px_0_6px_-6px_rgba(0,0,0,0.15)]">
                    {isMaster && r.master_id === user?.id && r.status === "in_progress" && !r.master_locked && (
                      <Button size="sm" variant="outline" onClick={() => release(r.id)}>Вернуть в общий список</Button>
                    )}
                    {isMaster && r.master_id !== user?.id && r.status === "in_progress" && !r.master_locked && (
                      <Button size="sm" onClick={() => claim(r.id)}>Взять в ремонт</Button>
                    )}
                    {r.status === "in_progress" && (isOwner || isManager || r.master_id === user?.id) && (
                      <Button size="sm" variant="outline" onClick={() => setStatus(r, "completed")}><Check className="h-4 w-4 mr-1" />Готово</Button>
                    )}
                    {r.status === "completed" && (canCloseFinancials || (isMaster && r.master_id === user?.id)) && (
                      <Button size="sm" variant="outline" onClick={() => setStatus(r, "paid_out")}><Wallet className="h-4 w-4 mr-1" />Оплачено, выдано</Button>
                    )}
                    {r.status === "completed" && (canCloseFinancials || (isMaster && r.master_id === user?.id)) && (
                      <Button size="sm" variant="outline" onClick={() => setStatus(r, "paid_out", true)}>Выдан в долг</Button>
                    )}
                    {r.status === "paid_out" && r.is_debt && (canCloseFinancials || (isMaster && r.master_id === user?.id)) && (
                      <Button size="sm" onClick={() => markDebtPaid(r)}><Wallet className="h-4 w-4 mr-1" />Оплачено</Button>
                    )}
                    {r.status === "paid_out" && (isOwner || isManager || r.master_id === user?.id) && (
                      <Button size="sm" variant="outline" onClick={() => setDetails(r)}>Подробнее</Button>
                    )}
                    {(isOwner || isManager) && (
                      <Button size="icon" variant="ghost" onClick={() => setEditing(r)} title="Редактировать"><Pencil className="h-4 w-4" /></Button>
                    )}
                    {isMaster && !isOwner && !isManager && r.master_id === user?.id && r.status === "in_progress" && (
                      <Button size="icon" variant="ghost" onClick={() => setEditing(r)} title="Редактировать"><Pencil className="h-4 w-4" /></Button>
                    )}
                    {isOwner && (
                      <Button size="icon" variant="ghost" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    )}
                  </TableCell>
                </TableRow>
                );
              })}
              {filteredRepairs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={14} className="text-center text-muted-foreground py-8">
                    Ремонтов нет
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {pageCount > 1 && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm">
          <span className="min-w-0 text-muted-foreground">{currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, filteredRepairs.length)} из {filteredRepairs.length}</span>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="icon" variant="outline" title="Предыдущая страница" aria-label="Предыдущая страница" disabled={currentPage === 0} onClick={() => setPageSelection({ key: pageKey, page: currentPage - 1 })}><ChevronLeft className="h-4 w-4" /></Button>
            <span className="min-w-12 text-center">{currentPage + 1} / {pageCount}</span>
            <Button size="icon" variant="outline" title="Следующая страница" aria-label="Следующая страница" disabled={currentPage + 1 === pageCount} onClick={() => setPageSelection({ key: pageKey, page: currentPage + 1 })}><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      )}
      {editing && <EditRepairDialog key={editing.id} repair={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); qc.invalidateQueries({ queryKey: ["repairs"] }); }} />}
      {details && <RepairDetailsDialog key={details.id} repair={details} masterName={details.master_id ? (masterById.get(details.master_id) ?? "—") : "—"} onClose={() => setDetails(null)} />}
    </div>
  );
}

function RepairDetailsDialog({ repair, masterName, onClose }: { repair: any; masterName?: string; onClose: () => void }) {
  const { data: parts } = useQuery({
    queryKey: ["repair-details-parts", repair.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("repair_parts" as any)
        .select("qty, unit_cost, unit_price, product:products(name)")
        .eq("repair_id", repair.id);
      if (error) throw error;
      return data as any[];
    },
  });

  const { data: legacyProduct } = useQuery({
    queryKey: ["repair-details-legacy", repair.id],
    queryFn: async () => {
      if (!repair.product_id) return null;
      const { data, error } = await supabase
        .from("products" as any)
        .select("name")
        .eq("id", repair.product_id)
        .maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });

  const partsList: { name: string; qty: number; cost: number; price: number }[] = [
    ...((parts ?? []).map((p: any) => ({
      name: p.product?.name ?? "Товар",
      qty: p.qty,
      cost: Number(p.unit_cost ?? 0),
      price: Number(p.unit_price ?? 0),
    }))),
    ...((parts ?? []).length === 0 && repair.product_id && repair.parts_qty > 0
      ? [{ name: legacyProduct?.name ?? "Товар", qty: repair.parts_qty, cost: 0, price: 0 }]
      : []),
  ];

  const total = computeTotal(repair);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ремонт {repair.repair_number ?? ""}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-xs text-muted-foreground">Принят в ремонт</div>
              <div>{fmtDate(repair.created_at)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Ремонт завершён</div>
              <div>{repair.completed_at ? fmtDate(repair.completed_at) : "—"}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Оплачен и выдан клиенту</div>
              <div>{repair.paid_out_at ? fmtDate(repair.paid_out_at) : "—"}</div>
            </div>
            <div />
            <div>
              <div className="text-xs text-muted-foreground">Велосипед</div>
              <div>{repair.bike?.model ?? repair.bike_label ?? "Внешний"}{repair.bike?.serial_number ? ` · №${repair.bike.serial_number}` : ""}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Клиент</div>
              <div>{repair.customer?.full_name ?? "—"}{repair.customer_phone || repair.customer?.phone ? ` · ${repair.customer_phone ?? repair.customer?.phone}` : ""}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Мастер</div>
              <div>{masterName ?? "—"}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Оплата</div>
              <div>{paymentLabelOf(repair.payment_source, repair.payment_splits)}</div>
            </div>
          </div>

          <div>
            <div className="text-xs text-muted-foreground">Что сделать</div>
            <div className="rounded border px-2 py-1">{repair.description || "—"}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Что сделано</div>
            <div className="rounded border border-primary/30 bg-primary/5 px-2 py-1">{repair.master_note || "—"}</div>
          </div>

          <div>
            <div className="text-xs text-muted-foreground mb-1">Списанные запчасти</div>
            {partsList.length === 0 ? (
              <div className="text-muted-foreground">Запчасти не списывались</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Запчасть</TableHead>
                    <TableHead>Кол-во</TableHead>
                    <TableHead>Цена</TableHead>
                    <TableHead>Сумма</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {partsList.map((p, i) => (
                    <TableRow key={i}>
                      <TableCell>{p.name}</TableCell>
                      <TableCell>{p.qty}</TableCell>
                      <TableCell>{p.price > 0 ? fmtMoney(p.price) : "—"}</TableCell>
                      <TableCell>{p.price > 0 ? fmtMoney(p.price * p.qty) : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 border-t pt-3">
            <div>
              <div className="text-xs text-muted-foreground">Детали</div>
              <div>{fmtMoney(repair.parts_cost)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Работа</div>
              <div>{fmtMoney(repair.labor_cost)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Скидка</div>
              <div>{Number(repair.discount) > 0 ? `${repair.discount}%` : "—"}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Итого</div>
              <div className="font-semibold">{fmtMoney(total)}</div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type PartRow = { product_id: string; qty: number };

function PartsEditor({
  products, parts, onChange,
}: {
  products: any[];
  parts: PartRow[];
  onChange: (next: PartRow[]) => void;
}) {
  const [search, setSearch] = useState("");
  const usedIds = new Set(parts.map((p) => p.product_id));
  const addable = (products ?? []).filter((p: any) => p.stock > 0 && !usedIds.has(p.id));
  const s = search.trim().toLowerCase();
  const filtered = s
    ? addable.filter((p: any) =>
        (p.name ?? "").toLowerCase().includes(s) ||
        (p.sku ?? "").toLowerCase().includes(s))
    : addable;
  const setQty = (i: number, q: number) => {
    const next = parts.slice();
    next[i] = { ...next[i], qty: Math.max(1, q | 0) };
    onChange(next);
  };
  const remove = (i: number) => {
    const next = parts.slice(); next.splice(i, 1); onChange(next);
  };
  const add = (productId: string) => {
    if (!productId) return;
    if (usedIds.has(productId)) return;
    onChange([...parts, { product_id: productId, qty: 1 }]);
    setSearch("");
  };
  const total = parts.reduce((s, r) => {
    const p = products.find((x: any) => x.id === r.product_id);
    return s + (p ? Number(p.price) * r.qty : 0);
  }, 0);

  return (
    <div className="space-y-2">
      <Label>Детали со склада</Label>
      <div className="space-y-2">
        {parts.map((row, i) => {
          const p = products.find((x: any) => x.id === row.product_id);
          const max = (p?.stock ?? 0) + row.qty;
          return (
            <div key={row.product_id} className="flex items-center gap-2">
              <div className="flex-1 text-sm">
                <div className="font-medium">{p?.name ?? "—"}</div>
                <div className="text-xs text-muted-foreground">{Number(p?.price ?? 0).toFixed(0)}₽ · ост. {p?.stock ?? 0}</div>
              </div>
              <Input type="number" min={1} max={max} value={row.qty}
                onChange={(e) => setQty(i, Number(e.target.value))} className="w-20" />
              <Button type="button" size="icon" variant="ghost" onClick={() => remove(i)}><X className="h-4 w-4" /></Button>
            </div>
          );
        })}
      </div>
      <div className="rounded-md border">
        <div className="relative border-b">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск запчасти по названию или артикулу…"
            className="pl-8 border-0 focus-visible:ring-0"
          />
        </div>
        <div className="max-h-48 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="px-3 py-4 text-center text-sm text-muted-foreground">
              {addable.length === 0 ? "Нет доступных деталей" : "Ничего не найдено"}
            </div>
          ) : (
            filtered.map((p: any) => (
              <button
                key={p.id}
                type="button"
                onClick={() => add(p.id)}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
              >
                {p.image_url ? (
                  <img src={p.image_url} alt="" className="h-8 w-8 rounded object-cover" />
                ) : (
                  <div className="h-8 w-8 rounded bg-muted" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium">{p.name}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {p.sku ? `${p.sku} · ` : ""}ост. {p.stock} · {Number(p.price).toFixed(0)}₽
                  </div>
                </div>
                <Plus className="h-4 w-4 text-muted-foreground shrink-0" />
              </button>
            ))
          )}
        </div>
      </div>
      <div className="text-xs text-right text-muted-foreground">Стоимость деталей: <b>{fmtMoney(total)}</b></div>
    </div>
  );
}

function NewRepairForm({ onDone }: { onDone: () => void }) {
  const { user, isOwner, isManager, isMaster } = useAuth();
  const { locationId, cityId, locations, cities } = useLocationCtx();
  const allowedLocations = isMaster
    ? locations
    : locationId
      ? locations.filter((l) => l.id === locationId)
      : locations.filter((l) => l.city_id === cityId);
  const canAssignMaster = isOwner || isManager || isMaster;
  const showMasterNoteField = isOwner || isManager;
  const [pickedLocationId, setPickedLocationId] = useState<string>(locationId ?? "");
  const [bikeId, setBikeId] = useState<string>("__external");
  const [bikeLabel, setBikeLabel] = useState("");
  const [description, setDescription] = useState("");
  const [masterNote, setMasterNote] = useState("");
  const [parts, setParts] = useState<PartRow[]>([]);
  const [labor, setLabor] = useState("");
  const [discount, setDiscount] = useState("0");
  const [overrideTotal, setOverrideTotal] = useState("");
  const [phone, setPhone] = useState("");
  const [customerName, setCustomerName] = useState("");
  
  const [paymentSource, setPaymentSource] = useState<string>("cash");
  const [paymentSplits, setPaymentSplits] = useState<PaymentSplit[]>([]);
  const [repairNumber, setRepairNumber] = useState<string>("");
  const [assignedMasterId, setAssignedMasterId] = useState<string>(isMaster && user?.id ? user.id : "__none");
  const [busy, setBusy] = useState(false);

  const { data: mastersList } = useQuery({
    queryKey: ["masters-map"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_masters");
      if (error) throw error;
      return data as { id: string; full_name: string | null }[];
    },
    enabled: canAssignMaster,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!pickedLocationId) return;
      const { data } = await supabase
        .from("repairs")
        .select("repair_number")
        .eq("location_id", pickedLocationId)
        .like("repair_number", "РМ-%")
        .order("created_at", { ascending: false })
        .limit(500);
      if (cancelled) return;
      const maxN = (data ?? []).reduce((m: number, r: any) => {
        const n = parseInt(String(r.repair_number ?? "").replace(/^РМ-/, ""), 10);
        return Number.isFinite(n) && n > m ? n : m;
      }, 0);
      setRepairNumber(`РМ-${maxN + 1}`);
    })();
    return () => { cancelled = true; };
  }, [pickedLocationId]);


  useEffect(() => {
    setBikeId("__external");
    setParts([]);
  }, [pickedLocationId]);

  const { data: bikes } = useQuery({
    queryKey: ["bikes-for-repair", pickedLocationId],
    queryFn: async () => {
      if (!pickedLocationId) return [];
      const { data } = await supabase.from("bikes").select("id,model,serial_number,location_id").eq("location_id", pickedLocationId).order("model");
      return data ?? [];
    },
  });
  // Велосипеды, у которых уже есть незакрытый ремонт — повторно принимать нельзя
  const { data: busyBikeIds } = useQuery({
    queryKey: ["repairs-open-bike-ids"],
    queryFn: async () => {
      const { data } = await supabase
        .from("repairs")
        .select("bike_id,status")
        .not("bike_id", "is", null)
        .neq("status", "paid_out");
      return new Set((data ?? []).map((r: any) => r.bike_id as string));
    },
  });
  const { data: products } = useQuery({
    queryKey: ["products-for-repair", pickedLocationId],
    queryFn: async () => {
      if (!pickedLocationId) return [];
      const { data } = await supabase.from("products").select("id,name,sku,image_url,price,cost,stock,location_id").is("deleted_at", null).eq("location_id", pickedLocationId).order("name");
      return data ?? [];
    },
  });
  const { data: customersAll } = useQuery({
    queryKey: ["customers-for-repair"],
    queryFn: async () => (await supabase.from("customers").select("id,full_name,phone").order("full_name")).data ?? [],
  });

  // Автозаполнение по телефону
  useEffect(() => {
    if (!phone || !customersAll) return;
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 4) return;
    const found = customersAll.find((c: any) => (c.phone ?? "").replace(/\D/g, "") === digits);
    if (found && !customerName) setCustomerName(found.full_name ?? "");
  }, [phone, customersAll]);

  // Автозаполнение по фамилии/имени клиента
  useEffect(() => {
    if (!customerName || !customersAll || phone) return;
    const q = customerName.trim().toLowerCase();
    if (q.length < 3) return;
    const found = customersAll.find((c: any) => (c.full_name ?? "").toLowerCase().includes(q));
    if (found && found.phone) setPhone(found.phone);
  }, [customerName, customersAll]);

  // Если выбрали наш велосипед — подтягиваем клиента из активной аренды
  useEffect(() => {
    if (!bikeId || bikeId === "__external") return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("rentals")
        .select("customer:customers(full_name,phone)")
        .eq("bike_id", bikeId)
        .in("status", ["active", "pending"])
        .order("created_at", { ascending: false })
        .limit(1);
      if (cancelled) return;
      const cust = (data as any[])?.[0]?.customer;
      if (cust) {
        if (!phone && cust.phone) setPhone(cust.phone);
        if (!customerName && cust.full_name) setCustomerName(cust.full_name);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bikeId]);


  const partsCost = useMemo(() => parts.reduce((s, r) => {
    const p = (products ?? []).find((x: any) => x.id === r.product_id);
    return s + (p ? Number(p.price) * r.qty : 0);
  }, 0), [parts, products]);

  const computedTotal = useMemo(() => {
    if (overrideTotal.trim() !== "") return Number(overrideTotal) || 0;
    return Math.max(0, (partsCost + (Number(labor) || 0)) * (1 - (Number(discount) || 0) / 100));
  }, [partsCost, labor, discount, overrideTotal]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickedLocationId) { toast.error("Выберите пункт"); return; }
    if (bikeId !== "__external" && busyBikeIds?.has(bikeId)) {
      toast.error("Этот велосипед уже в очереди на ремонт — завершите текущий ремонт");
      return;
    }
    
    
    setBusy(true);
    try {
      let customerId: string | null = null;
      if (phone) {
        const { data: existing } = await supabase.from("customers").select("id").eq("phone", phone).maybeSingle();
        if (existing) customerId = existing.id;
        else if (customerName) {
          const { data: c, error } = await supabase.from("customers").insert({ full_name: customerName, phone }).select().single();
          if (error) throw error;
          customerId = c.id;
        }
      }
      const { data: rep, error } = await supabase.from("repairs" as any).insert({
        bike_id: bikeId === "__external" ? null : bikeId,
        bike_label: bikeId === "__external" ? bikeLabel : null,
        location_id: pickedLocationId,
        description,
        product_id: null,
        parts_qty: 0,
        parts_cost: partsCost,
        labor_cost: Number(labor) || 0,
        discount: Number(discount) || 0,
        total_override: overrideTotal.trim() === "" ? null : Number(overrideTotal),
        customer_id: customerId,
        customer_phone: phone || null,
        master_id: canAssignMaster
          ? (assignedMasterId === "__none" ? (isMaster ? user?.id ?? null : null) : assignedMasterId)
          : (isMaster ? user?.id ?? null : null),
        master_locked: canAssignMaster && assignedMasterId !== "__none",
        ...paymentFields(paymentSource, paymentSplits),
        master_note: showMasterNoteField ? (masterNote || null) : null,
        repair_number: repairNumber.trim() || null,
      } as any).select("id").single() as any;
      if (error) throw error;
      if (parts.length > 0) {
        const rows = parts.map((r) => {
          const p = (products ?? []).find((x: any) => x.id === r.product_id);
          return {
            repair_id: rep!.id,
            product_id: r.product_id,
            qty: r.qty,
            unit_price: Number(p?.price ?? 0),
            unit_cost: Number(p?.cost ?? 0),
          };
        });
        const { error: pErr } = await supabase.from("repair_parts" as any).insert(rows);
        if (pErr) throw pErr;
      }
      toast.success("Добавлено"); onDone();
    } catch (err: any) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-2">
        <Label>Пункт</Label>
        <Select value={pickedLocationId} onValueChange={setPickedLocationId}>
          <SelectTrigger><SelectValue placeholder="Выберите пункт" /></SelectTrigger>
          <SelectContent>
            {allowedLocations.map((l) => {
              const c = cities.find((x) => x.id === l.city_id);
              return <SelectItem key={l.id} value={l.id}>{c?.name} · {l.name}</SelectItem>;
            })}
          </SelectContent>
        </Select>
      </div>

      {!pickedLocationId ? (
        <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">Выберите пункт, чтобы продолжить</div>
      ) : (
        <>
          <div className="space-y-2">
            <Label>Номер ремонта</Label>
            <Input value={repairNumber} onChange={(e) => setRepairNumber(e.target.value)} placeholder="РМ-1" />
          </div>
          <div className="space-y-2">
            <Label>Велосипед</Label>
            <Select value={bikeId} onValueChange={setBikeId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__external">Внешний (клиентский)</SelectItem>
                {(bikes ?? []).map((b: any) => {
                  const inRepair = busyBikeIds?.has(b.id);
                  return (
                    <SelectItem key={b.id} value={b.id} disabled={inRepair}>
                      {b.model} · {b.serial_number ?? "—"}{inRepair ? " — уже в ремонте" : ""}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
          {bikeId === "__external" && (
            <div className="space-y-2"><Label>Описание велосипеда</Label><Input value={bikeLabel} onChange={(e) => setBikeLabel(e.target.value)} /></div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Телефон клиента</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+7..." /></div>
            <div className="space-y-2"><Label>Имя клиента</Label><Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></div>
          </div>
          <div className="space-y-2"><Label>Что сделать</Label><Textarea value={description} onChange={(e) => setDescription(e.target.value)} required rows={2} placeholder="Опишите, что нужно сделать по ремонту" /></div>
          {showMasterNoteField && (
            <div className="space-y-2">
              <Label>Что сделано (заметка мастера)</Label>
              <Textarea value={masterNote} onChange={(e) => setMasterNote(e.target.value)} rows={2} placeholder="Заполняется, когда работы выполнены" />
            </div>
          )}

          <PartsEditor products={products ?? []} parts={parts} onChange={setParts} />
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Стоимость работы, ₽</Label><Input type="number" step="0.01" value={labor} onChange={(e) => setLabor(e.target.value)} /></div>
            <div className="space-y-2"><Label>Скидка, %</Label><Input type="number" step="0.01" min="0" max="100" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
          </div>
          <div className="space-y-2"><Label>Итог вручную, ₽ (опц.)</Label><Input type="number" step="0.01" value={overrideTotal} onChange={(e) => setOverrideTotal(e.target.value)} placeholder="перебивает расчёт" /></div>
          <div className="text-right text-sm">К оплате: <b className="text-lg">{fmtMoney(computedTotal)}</b></div>
          <div className="space-y-2">
            <Label>Форма оплаты</Label>
            <PaymentPicker value={paymentSource} splits={paymentSplits} total={computedTotal} sources={["qr", "card", "cash"]}
              onChange={(v, sp) => { setPaymentSource(v); setPaymentSplits(sp); }} />
          </div>
          {canAssignMaster && (
            <div className="space-y-2">
              <Label>Мастер (закрепить)</Label>
              <Select value={assignedMasterId} onValueChange={setAssignedMasterId}>
                <SelectTrigger><SelectValue placeholder="Не назначен" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">Не назначен (общий список)</SelectItem>
                  {(mastersList ?? []).map((m) => (
                    <SelectItem key={m.id} value={m.id}>{m.full_name ?? "Мастер"}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="text-xs text-muted-foreground">Если мастер выбран — он не сможет вернуть ремонт в общий список.</div>
            </div>
          )}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "..." : "Добавить"}</Button>
        </>
      )}
    </form>
  );
}

function EditRepairDialog({ repair, onClose, onDone }: { repair: any; onClose: () => void; onDone: () => void }) {
  const { isOwner, isManager, isMaster } = useAuth();
  const canAssignMaster = isOwner || isManager || isMaster;
  const locId: string | null = repair.location_id ?? repair.bike?.location_id ?? null;

  const { data: products } = useQuery({
    queryKey: ["products-for-repair-edit", locId],
    queryFn: async () => {
      if (!locId) return [];
      const { data } = await supabase.from("products").select("id,name,sku,image_url,price,cost,stock,location_id").is("deleted_at", null).eq("location_id", locId).order("name");
      return data ?? [];
    },
  });
  const { data: existingParts } = useQuery({
    queryKey: ["repair-parts", repair.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("repair_parts" as any).select("product_id,qty").eq("repair_id", repair.id);
      if (error) throw error;
      return (data ?? []) as unknown as PartRow[];
    },
  });
  const { data: mastersList } = useQuery({
    queryKey: ["masters-map"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_masters");
      if (error) throw error;
      return data as { id: string; full_name: string | null }[];
    },
    enabled: canAssignMaster,
  });

  const [parts, setParts] = useState<PartRow[]>([]);
  const [partsInitialized, setPartsInitialized] = useState(false);
  useEffect(() => {
    if (!partsInitialized && existingParts) {
      setParts(existingParts);
      setPartsInitialized(true);
    }
  }, [existingParts, partsInitialized]);

  const [description, setDescription] = useState<string>(repair.description ?? "");
  const [masterNote, setMasterNote] = useState<string>(repair.master_note ?? "");
  const [labor, setLabor] = useState<string>(String(repair.labor_cost ?? ""));
  const [discount, setDiscount] = useState<string>(String(repair.discount ?? "0"));
  const [overrideTotal, setOverrideTotal] = useState<string>(repair.total_override != null ? String(repair.total_override) : "");
  const [paymentSource, setPaymentSource] = useState<string>(repair.payment_source ?? "cash");
  const [paymentSplits, setPaymentSplits] = useState<PaymentSplit[]>(cleanSplits(repair.payment_splits));
  const [assignedMasterId, setAssignedMasterId] = useState<string>(repair.master_id ?? "__none");

  const [busy, setBusy] = useState(false);

  // Stock available to user = current stock + already-reserved qty for this repair
  const reservedByThis = new Map<string, number>();
  (existingParts ?? []).forEach((p) => reservedByThis.set(p.product_id, (reservedByThis.get(p.product_id) ?? 0) + p.qty));
  const productsAdj = (products ?? []).map((p: any) => ({ ...p, stock: Number(p.stock) + (reservedByThis.get(p.id) ?? 0) }));

  const partsCost = useMemo(() => parts.reduce((s, r) => {
    const p = productsAdj.find((x: any) => x.id === r.product_id);
    return s + (p ? Number(p.price) * r.qty : 0);
  }, 0), [parts, productsAdj]);

  const computedTotal = useMemo(() => {
    if (overrideTotal.trim() !== "") return Number(overrideTotal) || 0;
    return Math.max(0, (partsCost + (Number(labor) || 0)) * (1 - (Number(discount) || 0) / 100));
  }, [partsCost, labor, discount, overrideTotal]);

  const save = async () => {
    setBusy(true);
    try {
      // Replace parts: delete existing, insert new (triggers restore/deduct stock)
      const { error: dErr } = await supabase.from("repair_parts" as any).delete().eq("repair_id", repair.id);
      if (dErr) throw dErr;
      if (parts.length > 0) {
        const rows = parts.map((r) => {
          const p = productsAdj.find((x: any) => x.id === r.product_id);
          return {
            repair_id: repair.id,
            product_id: r.product_id,
            qty: r.qty,
            unit_price: Number(p?.price ?? 0),
            unit_cost: Number(p?.cost ?? 0),
          };
        });
        const { error: iErr } = await supabase.from("repair_parts" as any).insert(rows);
        if (iErr) throw iErr;
      }
      const patch: any = {
        description,
        master_note: masterNote || null,
        labor_cost: Number(labor) || 0,
        discount: Number(discount) || 0,
        total_override: overrideTotal.trim() === "" ? null : Number(overrideTotal),
        ...paymentFields(paymentSource, paymentSplits),
        parts_cost: partsCost,
      };
      if (canAssignMaster) {
        const newMasterId = assignedMasterId === "__none" ? null : assignedMasterId;
        patch.master_id = newMasterId;
        patch.master_locked = newMasterId != null;
      }
      
      const { error: uErr } = await supabase.from("repairs").update(patch).eq("id", repair.id);
      if (uErr) throw uErr;
      toast.success("Сохранено"); onDone();
    } catch (err: any) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Редактировать ремонт{repair.repair_number ? ` · ${repair.repair_number}` : ""}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
            <div className="text-xs text-muted-foreground">Велосипед</div>
            <div className="font-medium">
              {repair.bike?.model ?? repair.bike_label ?? "Внешний"}
              {repair.bike?.serial_number ? ` · №${repair.bike.serial_number}` : ""}
            </div>
            {(repair.bike?.frame_number || repair.bike?.motor_number) && (
              <div className="text-xs text-muted-foreground">
                {repair.bike?.frame_number ? `Рама: ${repair.bike.frame_number}` : ""}
                {repair.bike?.frame_number && repair.bike?.motor_number ? " · " : ""}
                {repair.bike?.motor_number ? `Мотор: ${repair.bike.motor_number}` : ""}
              </div>
            )}
          </div>

          <div className="space-y-2"><Label>Что сделать</Label><Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} /></div>
          <div className="space-y-2"><Label>Что сделано (заметка мастера)</Label><Textarea value={masterNote} onChange={(e) => setMasterNote(e.target.value)} rows={2} placeholder="Заполняется, когда работы выполнены" /></div>

          <PartsEditor products={productsAdj} parts={parts} onChange={setParts} />
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Стоимость работы, ₽</Label><Input type="number" step="0.01" value={labor} onChange={(e) => setLabor(e.target.value)} /></div>
            <div className="space-y-2"><Label>Скидка, %</Label><Input type="number" step="0.01" min="0" max="100" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
          </div>
          <div className="space-y-2"><Label>Итог вручную, ₽ (опц.)</Label><Input type="number" step="0.01" value={overrideTotal} onChange={(e) => setOverrideTotal(e.target.value)} placeholder="перебивает расчёт" /></div>
          <div className="text-right text-sm">К оплате: <b className="text-lg">{fmtMoney(computedTotal)}</b></div>
          <div className="space-y-2">
            <Label>Форма оплаты</Label>
            <PaymentPicker value={paymentSource} splits={paymentSplits} total={computedTotal} sources={["qr", "card", "cash"]}
              onChange={(v, sp) => { setPaymentSource(v); setPaymentSplits(sp); }} />
          </div>
          {canAssignMaster && (
            <div className="space-y-2">
              <Label>Мастер (закрепить)</Label>
              <Select value={assignedMasterId} onValueChange={setAssignedMasterId}>
                <SelectTrigger><SelectValue placeholder="Не назначен" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">Не назначен (общий список)</SelectItem>
                  {(mastersList ?? []).map((m) => (
                    <SelectItem key={m.id} value={m.id}>{m.full_name ?? "Мастер"}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="text-xs text-muted-foreground">Если мастер выбран — он не сможет вернуть ремонт в общий список.</div>
            </div>
          )}
          <Button onClick={save} disabled={busy} className="w-full">{busy ? "..." : "Сохранить"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
