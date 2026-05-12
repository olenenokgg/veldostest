import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtMoney, fmtDateTime, periodLabel, periodDays } from "@/lib/format";
import { Plus, Check, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/rentals")({ component: () => <AppShell><RentalsPage /></AppShell> });

function RentalsPage() {
  const qc = useQueryClient();
  const { isOwner } = useAuth();
  const [open, setOpen] = useState(false);

  const { data: rentals } = useQuery({
    queryKey: ["rentals"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rentals")
        .select("*, bike:bikes(model,serial_number), customer:customers(full_name,phone)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const userIds = Array.from(new Set((data ?? []).map((r: any) => r.user_id).filter(Boolean)));
      let profiles: Record<string, any> = {};
      if (userIds.length) {
        const { data: profs } = await supabase.from("profiles").select("id,full_name").in("id", userIds);
        profiles = Object.fromEntries((profs ?? []).map((p: any) => [p.id, p]));
      }
      return (data ?? []).map((r: any) => ({ ...r, profile: r.user_id ? profiles[r.user_id] : null }));
    },
  });

  const markReturned = async (id: string, bike_id: string) => {
    const { error } = await supabase.from("rentals").update({ status: "returned", returned_at: new Date().toISOString() }).eq("id", id);
    if (error) return toast.error(error.message);
    await supabase.from("bikes").update({ status: "available" }).eq("id", bike_id);
    qc.invalidateQueries({ queryKey: ["rentals"] });
    qc.invalidateQueries({ queryKey: ["bikes"] });
    qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    toast.success("Велосипед возвращён");
  };

  const remove = async (id: string) => {
    if (!confirm("Удалить аренду?")) return;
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
        {isOwner && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" /> Новая аренда</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Новая аренда</DialogTitle></DialogHeader>
              <NewRentalForm onDone={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["rentals"] }); qc.invalidateQueries({ queryKey: ["bikes"] }); }} />
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Клиент</TableHead>
                <TableHead>Велосипед</TableHead>
                <TableHead>Период</TableHead>
                <TableHead>Возврат до</TableHead>
                <TableHead>Оплачено</TableHead>
                <TableHead>Статус</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(rentals ?? []).map((r: any) => {
                const overdue = r.status === "active" && new Date(r.end_date) < new Date();
                return (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="font-medium">{r.customer?.full_name ?? r.profile?.full_name ?? "Клиент"}</div>
                      <div className="text-xs text-muted-foreground">{r.customer?.phone ?? (r.user_id ? "онлайн-бронь" : "")}</div>
                    </TableCell>
                    <TableCell>{r.bike?.model}<div className="text-xs text-muted-foreground">{r.bike?.serial_number}</div></TableCell>
                    <TableCell>{periodLabel(r.period)}</TableCell>
                    <TableCell>{fmtDateTime(r.end_date)}</TableCell>
                    <TableCell>{fmtMoney(r.amount_paid)}</TableCell>
                    <TableCell>
                      {r.status === "returned" ? <Badge variant="secondary">Возвращён</Badge>
                        : overdue ? <Badge variant="destructive">Просрочка</Badge>
                        : <Badge>Активна</Badge>}
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      {r.status === "active" && (
                        <Button size="sm" variant="outline" onClick={() => markReturned(r.id, r.bike_id)}>
                          <Check className="h-4 w-4 mr-1" /> Возврат
                        </Button>
                      )}
                      {isOwner && (
                        <Button size="icon" variant="ghost" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {(rentals ?? []).length === 0 && (
                <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">Аренд пока нет</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function NewRentalForm({ onDone }: { onDone: () => void }) {
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [bikeId, setBikeId] = useState("");
  const [period, setPeriod] = useState("week_1");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: bikes } = useQuery({
    queryKey: ["bikes-available"],
    queryFn: async () => {
      const { data } = await supabase.from("bikes").select("id,model,serial_number").eq("status", "available").order("model");
      return data ?? [];
    },
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data: customer, error: cErr } = await supabase
        .from("customers").insert({ full_name: customerName, phone: customerPhone }).select().single();
      if (cErr) throw cErr;

      const end = new Date(Date.now() + periodDays(period) * 86400_000).toISOString();
      const { error: rErr } = await supabase.from("rentals").insert({
        bike_id: bikeId, customer_id: customer.id, period: period as any,
        end_date: end, amount_paid: Number(amount) || 0,
      });
      if (rErr) throw rErr;
      await supabase.from("bikes").update({ status: "rented" }).eq("id", bikeId);
      toast.success("Аренда оформлена");
      onDone();
    } catch (err: any) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Имя клиента</Label><Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} required /></div>
        <div className="space-y-2"><Label>Телефон</Label><Input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} /></div>
      </div>
      <div className="space-y-2">
        <Label>Велосипед</Label>
        <Select value={bikeId} onValueChange={setBikeId} required>
          <SelectTrigger><SelectValue placeholder="Выберите велосипед" /></SelectTrigger>
          <SelectContent>
            {(bikes ?? []).map((b) => <SelectItem key={b.id} value={b.id}>{b.model} · {b.serial_number ?? "—"}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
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
        <div className="space-y-2"><Label>Оплачено, ₽</Label><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} required /></div>
      </div>
      <Button type="submit" disabled={busy || !bikeId} className="w-full">{busy ? "..." : "Оформить аренду"}</Button>
    </form>
  );
}
