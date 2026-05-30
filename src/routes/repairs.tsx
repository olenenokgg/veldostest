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
import { Plus, Check, Trash2, Wallet, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/repairs")({ component: () => <AppShell><RepairsPage /></AppShell> });

const computeTotal = (r: any) => {
  if (r.total_override != null) return Number(r.total_override);
  const sub = Number(r.parts_cost || 0) + Number(r.labor_cost || 0);
  const disc = Number(r.discount || 0);
  return Math.max(0, sub * (1 - disc / 100));
};

function statusBadge(s: string) {
  if (s === "paid_out") return <Badge variant="secondary" className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100">Оплачено, выдано</Badge>;
  if (s === "completed") return <Badge variant="secondary">Готово</Badge>;
  return <Badge>На ремонте</Badge>;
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

  const { data: repairs } = useQuery({
    queryKey: ["repairs", isMaster ? "master-all" : (locationId ?? cityId), isMaster ? "" : cityLocationIds.join(",")],
    queryFn: async () => {
      let q = supabase
        .from("repairs" as any)
        .select("*, bike:bikes(model,location_id), customer:customers(full_name,phone)")
        .order("created_at", { ascending: false });
      if (!isMaster) {
        if (locationId) q = q.eq("location_id", locationId);
        else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
        else return [];
      }
      const { data, error } = await q;
      if (error) throw error; return data;
    },
  });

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

  const setStatus = async (r: any, status: "completed" | "paid_out") => {
    const patch: any = { status };
    if (status === "completed") patch.completed_at = new Date().toISOString();
    if (isMaster && !r.master_id && user?.id) patch.master_id = user.id;
    const { error } = await supabase.from("repairs").update(patch).eq("id", r.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["repairs"] });
    qc.invalidateQueries({ queryKey: ["bikes"] });
    qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    toast.success(status === "paid_out" ? "Оплачено и выдано" : "Готово");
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

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Дата</TableHead>
              <TableHead>Велосипед / клиент</TableHead>
              <TableHead>Телефон</TableHead>
              <TableHead>Описание</TableHead>
              <TableHead>Детали</TableHead>
              <TableHead>Работа</TableHead>
              <TableHead>Скидка</TableHead>
              <TableHead>Итого</TableHead>
              <TableHead>Пункт</TableHead>
              <TableHead>Мастер</TableHead>
              <TableHead>Статус</TableHead>
              <TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(repairs ?? []).map((r: any) => {
                const locId = r.location_id ?? r.bike?.location_id ?? null;
                const loc = locId ? locById.get(locId) : null;
                return (
                <TableRow key={r.id}>
                  <TableCell className="text-sm text-muted-foreground">{fmtDate(r.created_at)}</TableCell>
                  <TableCell>
                    <div className="font-medium">{r.bike?.model ?? r.bike_label ?? "Внешний"}</div>
                    <div className="text-xs text-muted-foreground">{r.customer?.full_name ?? ""}</div>
                  </TableCell>
                  <TableCell className="text-sm">{isOwner ? (r.customer_phone ?? r.customer?.phone ?? "—") : maskPhone(r.customer_phone ?? r.customer?.phone)}</TableCell>
                  <TableCell className="max-w-[260px] text-sm">
                    <div>{r.description}</div>
                    {r.master_note && (
                      <div className="mt-1 text-xs rounded border border-primary/30 bg-primary/5 px-2 py-1 text-foreground">
                        <span className="font-medium">Заметка мастеру:</span> {r.master_note}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>{fmtMoney(r.parts_cost)}</TableCell>
                  <TableCell>{fmtMoney(r.labor_cost)}</TableCell>
                  <TableCell>{Number(r.discount) > 0 ? `${r.discount}%` : "—"}</TableCell>
                  <TableCell className="font-semibold">{fmtMoney(computeTotal(r))}</TableCell>
                  <TableCell className="text-sm">{loc ? loc.name : "—"}</TableCell>
                  <TableCell className="text-sm">{r.master_id ? (masterById.get(r.master_id) ?? "—") : <span className="text-muted-foreground">не назначен</span>}</TableCell>
                  <TableCell>{statusBadge(r.status)}</TableCell>
                  <TableCell className="text-right space-x-1 whitespace-nowrap">
                    {r.status === "in_progress" && (isOwner || isManager || r.master_id === user?.id || (isMaster && !r.master_id)) && (
                      <Button size="sm" variant="outline" onClick={() => setStatus(r, "completed")}><Check className="h-4 w-4 mr-1" />Готово</Button>
                    )}
                    {r.status === "completed" && canCloseFinancials && (
                      <Button size="sm" variant="outline" onClick={() => setStatus(r, "paid_out")}><Wallet className="h-4 w-4 mr-1" />Оплачено, выдано</Button>
                    )}
                    {(isOwner || isManager) && r.status !== "paid_out" && (
                      <Button size="icon" variant="ghost" onClick={() => setEditing(r)} title="Редактировать"><Pencil className="h-4 w-4" /></Button>
                    )}
                    {isOwner && (
                      <Button size="icon" variant="ghost" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    )}
                  </TableCell>
                </TableRow>
                );
              })}
              {(repairs ?? []).length === 0 && <TableRow><TableCell colSpan={12} className="text-center text-muted-foreground py-8">Ремонтов нет</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {editing && <EditRepairDialog key={editing.id} repair={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); qc.invalidateQueries({ queryKey: ["repairs"] }); }} />}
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
  const needPickMaster = isOwner || isManager;
  const [pickedLocationId, setPickedLocationId] = useState<string>(locationId ?? "");
  const [bikeId, setBikeId] = useState<string>("__external");
  const [bikeLabel, setBikeLabel] = useState("");
  const [description, setDescription] = useState("");
  const [masterNote, setMasterNote] = useState("");
  const [productId, setProductId] = useState<string>("__none");
  const [partsQty, setPartsQty] = useState("1");
  const [parts, setParts] = useState("");
  const [labor, setLabor] = useState("");
  const [discount, setDiscount] = useState("0");
  const [overrideTotal, setOverrideTotal] = useState("");
  const [phone, setPhone] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [masterId, setMasterId] = useState<string>(user?.id ?? "");
  const [paymentSource, setPaymentSource] = useState<string>("cash");
  const [busy, setBusy] = useState(false);

  // reset bike/product when location changes
  useEffect(() => {
    setBikeId("__external");
    setProductId("__none");
  }, [pickedLocationId]);

  const { data: bikes } = useQuery({
    queryKey: ["bikes-for-repair", pickedLocationId],
    queryFn: async () => {
      if (!pickedLocationId) return [];
      const { data } = await supabase.from("bikes").select("id,model,serial_number,location_id").eq("location_id", pickedLocationId).order("model");
      return data ?? [];
    },
  });
  const { data: products } = useQuery({
    queryKey: ["products-for-repair", pickedLocationId],
    queryFn: async () => {
      if (!pickedLocationId) return [];
      const { data } = await supabase.from("products").select("id,name,price,cost,stock,location_id").eq("location_id", pickedLocationId).order("name");
      return data ?? [];
    },
  });
  const { data: masters } = useQuery({
    queryKey: ["masters-list"], enabled: needPickMaster,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_masters");
      if (error) throw error; return data ?? [];
    },
  });

  const selectedProduct = (products ?? []).find((p: any) => p.id === productId);
  const computedTotal = useMemo(() => {
    if (overrideTotal.trim() !== "") return Number(overrideTotal) || 0;
    return Math.max(0, ((Number(parts) || 0) + (Number(labor) || 0)) * (1 - (Number(discount) || 0) / 100));
  }, [parts, labor, discount, overrideTotal]);

  // авто-цена детали
  useEffect(() => {
    if (productId === "__none") return;
    const p = (products ?? []).find((x: any) => x.id === productId);
    if (p) setParts(String(Number(p.price) * (Number(partsQty) || 1)));
  }, [productId, partsQty, products]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickedLocationId) { toast.error("Выберите пункт"); return; }
    if (needPickMaster && !masterId) { toast.error("Выберите мастера"); return; }
    setBusy(true);
    try {
      // upsert customer if phone provided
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
      const qty = Math.max(1, Number(partsQty) || 1);
      const { error } = await supabase.from("repairs" as any).insert({
        bike_id: bikeId === "__external" ? null : bikeId,
        bike_label: bikeId === "__external" ? bikeLabel : null,
        location_id: pickedLocationId,
        description,
        product_id: productId === "__none" ? null : productId,
        parts_qty: productId === "__none" ? 0 : qty,
        parts_cost: Number(parts) || 0,
        labor_cost: Number(labor) || 0,
        discount: Number(discount) || 0,
        total_override: overrideTotal.trim() === "" ? null : Number(overrideTotal),
        customer_id: customerId,
        customer_phone: phone || null,
        master_id: needPickMaster ? masterId : user?.id,
        payment_source: paymentSource,
        master_note: needPickMaster ? (masterNote || null) : null,
      } as any);
      if (error) throw error;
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
        <p className="text-xs text-muted-foreground">Сначала выберите пункт — велосипеды и детали со склада подгрузятся только из него</p>
      </div>

      {!pickedLocationId ? (
        <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          Выберите пункт, чтобы продолжить
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <Label>Велосипед</Label>
            <Select value={bikeId} onValueChange={setBikeId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__external">Внешний (клиентский)</SelectItem>
                {(bikes ?? []).map((b: any) => <SelectItem key={b.id} value={b.id}>{b.model} · {b.serial_number ?? "—"}</SelectItem>)}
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
          <div className="space-y-2"><Label>Что сделано</Label><Textarea value={description} onChange={(e) => setDescription(e.target.value)} required rows={2} /></div>
          {needPickMaster && (
            <div className="space-y-2">
              <Label>Заметка мастеру</Label>
              <Textarea value={masterNote} onChange={(e) => setMasterNote(e.target.value)} rows={2} placeholder="Инструкции, пожелания, что проверить и т.п." />
            </div>
          )}
          <div className="space-y-2">
            <Label>Деталь со склада (вычитается автоматически)</Label>
            <Select value={productId} onValueChange={setProductId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">Без детали</SelectItem>
                {(products ?? []).map((p: any) => (
                  <SelectItem key={p.id} value={p.id} disabled={p.stock <= 0}>
                    {p.name} · ост. {p.stock} · {Number(p.price).toFixed(0)}₽
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedProduct && (
              <p className="text-xs text-muted-foreground">Себестоимость: {Number(selectedProduct.cost).toFixed(0)}₽ за шт.</p>
            )}
          </div>
          {productId !== "__none" && (
            <div className="space-y-2"><Label>Кол-во деталей</Label><Input type="number" min="1" value={partsQty} onChange={(e) => setPartsQty(e.target.value)} /></div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Цена деталей клиенту, ₽</Label><Input type="number" step="0.01" value={parts} onChange={(e) => setParts(e.target.value)} /></div>
            <div className="space-y-2"><Label>Стоимость работы, ₽</Label><Input type="number" step="0.01" value={labor} onChange={(e) => setLabor(e.target.value)} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Скидка, %</Label><Input type="number" step="0.01" min="0" max="100" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
            <div className="space-y-2"><Label>Итог вручную, ₽ (опц.)</Label><Input type="number" step="0.01" value={overrideTotal} onChange={(e) => setOverrideTotal(e.target.value)} placeholder="перебивает расчёт" /></div>
          </div>
          <div className="text-right text-sm">К оплате: <b className="text-lg">{fmtMoney(computedTotal)}</b></div>
          <div className="space-y-2">
            <Label>Форма оплаты</Label>
            <Select value={paymentSource} onValueChange={setPaymentSource}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="qr">QR</SelectItem>
                <SelectItem value="cash">Наличные</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {needPickMaster && (
            <div className="space-y-2">
              <Label>Мастер</Label>
              <Select value={masterId} onValueChange={setMasterId}>
                <SelectTrigger><SelectValue placeholder="Выберите мастера" /></SelectTrigger>
                <SelectContent>
                  {(masters ?? []).map((m: any) => (
                    <SelectItem key={m.id} value={m.id}>{m.full_name ?? m.id.slice(0, 8)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "..." : "Добавить"}</Button>
        </>
      )}
    </form>
  );
}
