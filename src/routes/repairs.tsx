import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
import { fmtMoney, fmtDate } from "@/lib/format";
import { Plus, Check, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/repairs")({ component: () => <AppShell><RepairsPage /></AppShell> });

function RepairsPage() {
  const qc = useQueryClient();
  const { user, isOwner, isManager, isMaster } = useAuth();
  const canCreate = isOwner || isManager || isMaster;
  const [open, setOpen] = useState(false);

  const { data: repairs } = useQuery({
    queryKey: ["repairs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("repairs")
        .select("*, bike:bikes(model), customer:customers(full_name,phone)")
        .order("created_at", { ascending: false });
      if (error) throw error; return data;
    },
  });

  const complete = async (id: string) => {
    const { error } = await supabase.from("repairs").update({ status: "completed", completed_at: new Date().toISOString() }).eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["repairs"] }); qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    toast.success("Ремонт завершён");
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
            <DialogContent>
              <DialogHeader><DialogTitle>Новая работа</DialogTitle></DialogHeader>
              <NewRepairForm onDone={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["repairs"] }); }} />
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Дата</TableHead><TableHead>Велосипед / клиент</TableHead><TableHead>Описание</TableHead>
              <TableHead>Детали</TableHead><TableHead>Работа</TableHead><TableHead>Итого</TableHead>
              <TableHead>Статус</TableHead><TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(repairs ?? []).map((r: any) => (
                <TableRow key={r.id}>
                  <TableCell className="text-sm text-muted-foreground">{fmtDate(r.created_at)}</TableCell>
                  <TableCell>
                    <div className="font-medium">{r.bike?.model ?? r.bike_label ?? "Внешний"}</div>
                    <div className="text-xs text-muted-foreground">{r.customer?.full_name ?? ""}</div>
                  </TableCell>
                  <TableCell className="max-w-[260px] text-sm">{r.description}</TableCell>
                  <TableCell>{fmtMoney(r.parts_cost)}</TableCell>
                  <TableCell>{fmtMoney(r.labor_cost)}</TableCell>
                  <TableCell className="font-semibold">{fmtMoney(Number(r.parts_cost) + Number(r.labor_cost))}</TableCell>
                  <TableCell>
                    {r.status === "completed" ? <Badge variant="secondary">Готово</Badge> : <Badge>В работе</Badge>}
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    {r.status !== "completed" && (isOwner || isManager || r.master_id === user?.id) && (
                      <Button size="sm" variant="outline" onClick={() => complete(r.id)}><Check className="h-4 w-4 mr-1" />Готово</Button>
                    )}
                    {isOwner && (
                      <Button size="icon" variant="ghost" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {(repairs ?? []).length === 0 && <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">Ремонтов нет</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function NewRepairForm({ onDone }: { onDone: () => void }) {
  const { user, isOwner, isManager } = useAuth();
  const needPickMaster = isOwner || isManager;
  const [bikeId, setBikeId] = useState<string>("__external");
  const [bikeLabel, setBikeLabel] = useState("");
  const [description, setDescription] = useState("");
  const [productId, setProductId] = useState<string>("__none");
  const [partsQty, setPartsQty] = useState("1");
  const [parts, setParts] = useState(""); const [labor, setLabor] = useState("");
  const [masterId, setMasterId] = useState<string>(user?.id ?? "");
  const [busy, setBusy] = useState(false);

  const { data: bikes } = useQuery({
    queryKey: ["bikes-all"],
    queryFn: async () => (await supabase.from("bikes").select("id,model,serial_number").order("model")).data ?? [],
  });

  const { data: products } = useQuery({
    queryKey: ["products-for-repair"],
    queryFn: async () => (await supabase.from("products").select("id,name,price,cost,stock").order("name")).data ?? [],
  });

  const { data: masters } = useQuery({
    queryKey: ["masters-list"],
    enabled: isOwner,
    queryFn: async () => {
      const { data: roles } = await supabase.from("user_roles").select("user_id").eq("role", "repair_master");
      const ids = (roles ?? []).map((r: any) => r.user_id);
      if (!ids.length) return [];
      const { data: profs } = await supabase.from("profiles").select("id,full_name").in("id", ids);
      return profs ?? [];
    },
  });

  const selectedProduct = (products ?? []).find((p: any) => p.id === productId);

  const onPickProduct = (id: string) => {
    setProductId(id);
    if (id !== "__none") {
      const p = (products ?? []).find((x: any) => x.id === id);
      if (p && !parts) setParts(String(Number(p.price) * (Number(partsQty) || 1)));
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      const qty = Math.max(1, Number(partsQty) || 1);
      const { error } = await supabase.from("repairs").insert({
        bike_id: bikeId === "__external" ? null : bikeId,
        bike_label: bikeId === "__external" ? bikeLabel : null,
        description,
        product_id: productId === "__none" ? null : productId,
        parts_qty: productId === "__none" ? 0 : qty,
        parts_cost: Number(parts) || 0,
        labor_cost: Number(labor) || 0,
        master_id: isOwner ? (masterId || null) : user?.id,
      });
      if (error) throw error;
      toast.success("Добавлено"); onDone();
    } catch (err: any) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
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
        <div className="space-y-2"><Label>Описание велосипеда / клиент</Label><Input value={bikeLabel} onChange={(e) => setBikeLabel(e.target.value)} /></div>
      )}
      <div className="space-y-2"><Label>Что сделано</Label><Textarea value={description} onChange={(e) => setDescription(e.target.value)} required rows={3} /></div>
      <div className="space-y-2">
        <Label>Деталь со склада</Label>
        <Select value={productId} onValueChange={onPickProduct}>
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
      {isOwner && (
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
    </form>
  );
}
