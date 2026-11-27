import { PaymentPicker } from "@/components/payment-picker";
import { cleanSplits, paymentFields, paymentLabelOf, type PaymentSplit } from "@/lib/finance";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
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
import { Plus, Check, Trash2, Wallet, Pencil, X, Search, Undo2, Wrench, Eye, HandCoins, BadgeCheck } from "lucide-react";
import { toast } from "sonner";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/repairs")({ component: () => <AppShell><RepairsPage /></AppShell> });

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

const dShort = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" }) : "—";

const n0 = (x: number | null | undefined) => new Intl.NumberFormat("ru-RU").format(Number(x ?? 0));

function statusBadge(r: any) {
  const s = r.status;
  const compact = "h-5 px-1.5 py-0 text-[10px]";
  if (s === "paid_out" && r.is_debt) return <Badge variant="destructive" className={compact}>Выдан (долг)</Badge>;
  if (s === "paid_out") return <Badge variant="secondary" className={`${compact} bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100`}>Оплачено, выдано</Badge>;
  if (s === "completed") return <Badge variant="secondary" className={compact}>Готово</Badge>;
  if (s === "in_progress" && r.master_id) return <Badge className={`${compact} bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100`}>В работе</Badge>;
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
  const [cap, setCap] = useState(8);
  const [limit, setLimit] = useState(8);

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

  const filtered = useMemo(() => (repairs ?? []).filter((r: any) => {
    if (!matchTab(r, statusTab)) return false;
    if (isMaster && !isOwner && !isManager && masterTab === "mine" && r.master_id !== user?.id) return false;
    if (!search.trim()) return true;
    const s = search.trim().toLowerCase();
    return (
      (r.repair_number ?? "").toLowerCase().includes(s) ||
      String(r.repair_number ?? "").replace(/^РМ-/i, "").toLowerCase().includes(s) ||
      (r.bike?.serial_number ?? "").toLowerCase().includes(s) ||
      (r.bike?.model ?? "").toLowerCase().includes(s) ||
      (r.bike_label ?? "").toLowerCase().includes(s) ||
      (r.customer?.full_name ?? "").toLowerCase().includes(s) ||
      (r.customer_phone ?? "").toLowerCase().includes(s) ||
      (r.customer?.phone ?? "").toLowerCase().includes(s) ||
      (r.description ?? "").toLowerCase().includes(s)
    );
  }), [repairs, statusTab, masterTab, search, isMaster, isOwner, isManager, user?.id]);

  useEffect(() => {
    const calc = () => {
      const h = window.innerHeight;
      setCap(h < 768 ? 3 : h < 900 ? 7 : 12);
    };
    calc();
    window.addEventListener("resize", calc);
    return () => window.removeEventListener("resize", calc);
  }, []);

  useEffect(() => { setLimit(cap); }, [cap, statusTab, masterTab, search]);

  const shown = filtered.slice(0, limit);
  const debtCount = (repairs ?? []).filter((r: any) => r.status === "paid_out" && r.is_debt).length;
  const masterOnly = !isOwner;

  const act = (
    label: string,
    icon: any,
    onClick: () => void,
    compact: boolean,
    variant: "default" | "outline" | "ghost" = "outline",
  ) => (
    <Button
      size={compact ? "icon" : "sm"}
      variant={variant}
      title={label}
      onClick={onClick}
      className={compact ? "h-7 w-7 shrink-0" : "h-7 shrink-0 px-2 text-xs"}
    >
      {icon}
      {!compact && <span className="ml-1">{label}</span>}
    </Button>
  );

  const rowActions = (r: any, compact: boolean) => {
    const mine = r.master_id === user?.id;
    const canClose = canCloseFinancials || (isMaster && mine);
    return (
      <>
        {isMaster && mine && r.status === "in_progress" && !r.master_locked &&
          act("Вернуть в общий список", <Undo2 className="h-4 w-4" />, () => release(r.id), compact)}
        {isMaster && !mine && r.status === "in_progress" && !r.master_locked &&
          act("Взять в ремонт", <Wrench className="h-4 w-4" />, () => claim(r.id), compact, "default")}
        {r.status === "in_progress" && (isOwner || isManager || mine) &&
          act("Готово", <Check className="h-4 w-4" />, () => setStatus(r, "completed"), compact)}
        {r.status === "completed" && canClose &&
          act("Оплачено, выдано", <Wallet className="h-4 w-4" />, () => setStatus(r, "paid_out"), compact)}
        {r.status === "completed" && canClose &&
          act("Выдан в долг", <HandCoins className="h-4 w-4" />, () => setStatus(r, "paid_out", true), compact)}
        {r.status === "paid_out" && r.is_debt && canClose &&
          act("Оплачено", <BadgeCheck className="h-4 w-4" />, () => markDebtPaid(r), compact, "default")}
        {r.status === "paid_out" && (isOwner || isManager || mine) &&
          act("Подробнее", <Eye className="h-4 w-4" />, () => setDetails(r), compact)}
        {(isOwner || isManager) &&
          act("Редактировать", <Pencil className="h-4 w-4" />, () => setEditing(r), compact, "ghost")}
        {isMaster && !isOwner && !isManager && mine && r.status === "in_progress" &&
          act("Редактировать", <Pencil className="h-4 w-4" />, () => setEditing(r), compact, "ghost")}
        {isOwner &&
          act("Удалить", <Trash2 className="h-4 w-4 text-destructive" />, () => remove(r.id), compact, "ghost")}
      </>
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <h1 className="text-xl font-bold leading-none">Ремонты</h1>
        <span className="hidden text-xs text-muted-foreground 2xl:inline">Учёт работ мастеров</span>
        <div className="inline-flex rounded-md border p-0.5 bg-muted/30">
          {([["all","Все"],["in_progress","В работе"],["completed","Готов"],["paid","Оплачен (выдан)"],["debt","Выдан (долг)"]] as const).map(([k,l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setStatusTab(k)}
              className={`rounded px-2 py-1 text-xs ${statusTab === k ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              {l}{k === "debt" ? ` (${debtCount})` : ""}
            </button>
          ))}
        </div>
        {isMaster && (
          <div className="inline-flex rounded-md border p-0.5 bg-muted/30">
            <button
              type="button"
              onClick={() => setMasterTab("all")}
              className={`rounded px-2 py-1 text-xs ${masterTab === "all" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              Все ремонты
            </button>
            <button
              type="button"
              onClick={() => setMasterTab("mine")}
              className={`rounded px-2 py-1 text-xs ${masterTab === "mine" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              Мои ремонты
            </button>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          <div className="relative w-44 sm:w-56">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск: №, велосипед, клиент…"
              className="h-8 pl-8 text-xs"
            />
            {search && (
              <button onClick={() => setSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {canCreate && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="sm" className="h-8 text-xs"><Plus className="mr-1 h-3.5 w-3.5" /> Новый ремонт</Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader><DialogTitle>Новая работа</DialogTitle></DialogHeader>
                <NewRepairForm onDone={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["repairs"] }); }} />
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <div className="hidden xl:block">
            <Table className="table-fixed text-xs">
              <TableHeader><TableRow>
                <TableHead className="w-[52px] px-2 text-[11px]">№</TableHead>
                <TableHead className="w-[84px] px-2 text-[11px]">Даты</TableHead>
                <TableHead className="w-[150px] px-2 text-[11px]">Велосипед / клиент</TableHead>
                <TableHead className="w-[86px] px-2 text-[11px]">Телефон</TableHead>
                <TableHead className="px-2 text-[11px]">Описание</TableHead>
                <TableHead className="w-[92px] px-2 text-[11px]">Сумма, ₽</TableHead>
                {!masterOnly && <TableHead className="w-[92px] px-2 text-[11px]">Пункт · мастер</TableHead>}
                <TableHead className="w-[104px] px-2 text-[11px]">Статус · оплата</TableHead>
                <TableHead className="w-[150px] px-2 text-right text-[11px]">Действия</TableHead>
              </TableRow></TableHeader>

              <TableBody>
                {shown.map((r: any) => {
                  const locId = r.location_id ?? r.bike?.location_id ?? null;
                  const loc = locId ? locById.get(locId) : null;
                  const bikeName = `${r.bike?.model ?? r.bike_label ?? "Внешний"}${r.bike?.serial_number ? ` · №${r.bike.serial_number}` : ""}`;
                  const client = r.customer?.full_name ?? "";
                  const phone = r.customer_phone ?? r.customer?.phone ?? "—";
                  const masterName = r.master_id ? (masterById.get(r.master_id) ?? "—") : "не назначен";
                  return (
                    <TableRow key={r.id} className="align-top">
                      <TableCell className="px-2 py-1.5 font-mono text-[11px]">{r.repair_number ?? "—"}</TableCell>
                      <TableCell className="whitespace-nowrap px-2 py-1.5 text-[10px] leading-[1.15] text-muted-foreground">
                        <div>приём {dShort(r.created_at)}</div>
                        {r.completed_at && <div>готов {dShort(r.completed_at)}</div>}
                        {r.paid_out_at && <div>выдан {dShort(r.paid_out_at)}</div>}
                      </TableCell>
                      <TableCell className="px-2 py-1.5 text-xs">
                        <div className="truncate font-medium" title={bikeName}>{bikeName}</div>
                        <div className="truncate text-muted-foreground" title={client}>{client}</div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-2 py-1.5 text-[11px]">{phone}</TableCell>
                      <TableCell className="px-2 py-1.5 text-xs">
                        <div className="line-clamp-2" title={r.description ?? ""}>{r.description}</div>
                        {r.master_note && (
                          <div className="truncate text-[11px] text-muted-foreground" title={`Что сделано: ${r.master_note}`}>
                            сделано: {r.master_note}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-2 py-1.5 text-[11px] leading-tight">
                        <div className="font-semibold">{fmtMoney(computeTotal(r))}</div>
                        <div className="text-muted-foreground">{n0(r.parts_cost)} + {n0(r.labor_cost)}</div>
                        {Number(r.discount) > 0 && <div className="text-muted-foreground">скидка {r.discount}%</div>}
                      </TableCell>
                      {!masterOnly && (
                        <TableCell className="px-2 py-1.5 text-[11px] leading-tight">
                          <div className="truncate" title={loc?.name ?? "—"}>{loc ? loc.name : "—"}</div>
                          <div className="truncate text-muted-foreground" title={masterName}>{masterName}</div>
                        </TableCell>
                      )}
                      <TableCell className="px-2 py-1.5 text-[11px] leading-tight">
                        {statusBadge(r)}
                        <div className="mt-0.5 truncate text-muted-foreground">{paymentLabelOf(r.payment_source, r.payment_splits)}</div>
                      </TableCell>
                      <TableCell className="px-2 py-1.5">
                        <div className="flex flex-wrap justify-end gap-0.5">{rowActions(r, true)}</div>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={masterOnly ? 8 : 9} className="py-8 text-center text-muted-foreground">
                      Ремонтов нет
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div className="divide-y xl:hidden">
            {shown.map((r: any) => {
              const locId = r.location_id ?? r.bike?.location_id ?? null;
              const loc = locId ? locById.get(locId) : null;
              const bikeName = `${r.bike?.model ?? r.bike_label ?? "Внешний"}${r.bike?.serial_number ? ` · №${r.bike.serial_number}` : ""}`;
              const client = r.customer?.full_name ?? "";
              const phone = r.customer_phone ?? r.customer?.phone ?? "—";
              const masterName = r.master_id ? (masterById.get(r.master_id) ?? "—") : "не назначен";
              return (
                <div key={r.id} className="space-y-0.5 p-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px]">{r.repair_number ?? "—"}</span>
                    {statusBadge(r)}
                    <span className="ml-auto whitespace-nowrap text-sm font-semibold">{fmtMoney(computeTotal(r))}</span>
                  </div>
                  <div className="truncate text-sm font-medium" title={`${bikeName} · ${client} · ${phone}`}>
                    {bikeName}
                    <span className="font-normal text-muted-foreground"> · {client} · {phone}</span>
                  </div>
                  <div className="line-clamp-1 text-xs" title={r.description ?? ""}>{r.description}</div>
                  {r.master_note && (
                    <div className="line-clamp-1 rounded border border-primary/30 bg-primary/5 px-2 py-0.5 text-[11px]">
                      <span className="font-medium">Что сделано:</span> {r.master_note}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <div
                      className="min-w-0 flex-1 truncate text-[11px] leading-tight text-muted-foreground"
                      title={`приём ${dShort(r.created_at)}${r.completed_at ? ` · готов ${dShort(r.completed_at)}` : ""}${r.paid_out_at ? ` · выдан ${dShort(r.paid_out_at)}` : ""} · ${n0(r.parts_cost)} + ${n0(r.labor_cost)}${Number(r.discount) > 0 ? ` · скидка ${r.discount}%` : ""} · ${loc ? loc.name : "—"} · ${masterName} · ${paymentLabelOf(r.payment_source, r.payment_splits)}`}
                    >
                      приём {dShort(r.created_at)}
                      {r.completed_at && <> · готов {dShort(r.completed_at)}</>}
                      {r.paid_out_at && <> · выдан {dShort(r.paid_out_at)}</>}
                      {" · "}{n0(r.parts_cost)} + {n0(r.labor_cost)}
                      {Number(r.discount) > 0 && <> · скидка {r.discount}%</>}
                      {" · "}{loc ? loc.name : "—"} · {masterName}
                      {" · "}{paymentLabelOf(r.payment_source, r.payment_splits)}
                    </div>
                    <div className="flex shrink-0 gap-0.5">{rowActions(r, true)}</div>
                  </div>
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="py-8 text-center text-muted-foreground">Ремонтов нет</div>
            )}
          </div>

          {filtered.length > shown.length && (
            <div className="border-t p-2">
              <Button variant="outline" size="sm" onClick={() => setLimit(limit + cap)}>
                Показать ещё ({filtered.length - shown.length})
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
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
