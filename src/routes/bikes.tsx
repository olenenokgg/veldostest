import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2, Pencil } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { bikeStatusLabel, fmtMoney } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { ImageUpload } from "@/components/image-upload";

export const Route = createFileRoute("/bikes")({ component: () => <AppShell><BikesPage /></AppShell> });

function BikesPage() {
  const qc = useQueryClient();
  const { isOwner } = useAuth();
  const [open, setOpen] = useState(false);
  const [model, setModel] = useState("");
  const [serial, setSerial] = useState("");
  const [pw1, setPw1] = useState(""); const [pw2, setPw2] = useState(""); const [pm1, setPm1] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  const { data: bikes } = useQuery({
    queryKey: ["bikes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("bikes").select("*").order("model");
      if (error) throw error; return data;
    },
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.from("bikes").insert({
      model, serial_number: serial || null, image_url: imageUrl,
      price_week_1: Number(pw1) || 0, price_week_2: Number(pw2) || 0, price_month_1: Number(pm1) || 0,
    });
    if (error) return toast.error(error.message);
    setOpen(false); setModel(""); setSerial(""); setPw1(""); setPw2(""); setPm1(""); setImageUrl(null);
    qc.invalidateQueries({ queryKey: ["bikes"] });
    toast.success("Добавлено");
  };

  const remove = async (id: string) => {
    if (!confirm("Удалить велосипед?")) return;
    const { error } = await supabase.from("bikes").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["bikes"] });
    toast.success("Удалено");
  };

  const variant = (s: string) =>
    s === "available" ? "default" : s === "rented" ? "secondary" : s === "maintenance" ? "outline" : "destructive";

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Велосипеды</h1>
          <p className="text-muted-foreground mt-1">Парк электровелосипедов</p>
        </div>
        {isOwner && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" /> Добавить</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Новый велосипед</DialogTitle></DialogHeader>
              <form onSubmit={submit} className="space-y-3">
                <div className="space-y-2"><Label>Фото</Label><ImageUpload value={imageUrl} onChange={setImageUrl} folder="bikes" /></div>
                <div className="space-y-2"><Label>Модель</Label><Input value={model} onChange={(e) => setModel(e.target.value)} required /></div>
                <div className="space-y-2"><Label>Серийный номер</Label><Input value={serial} onChange={(e) => setSerial(e.target.value)} /></div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-2"><Label>1 неделя, ₽</Label><Input type="number" value={pw1} onChange={(e) => setPw1(e.target.value)} required /></div>
                  <div className="space-y-2"><Label>2 недели, ₽</Label><Input type="number" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></div>
                  <div className="space-y-2"><Label>1 месяц, ₽</Label><Input type="number" value={pm1} onChange={(e) => setPm1(e.target.value)} required /></div>
                </div>
                <Button type="submit" className="w-full">Сохранить</Button>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Модель</TableHead><TableHead>Серийный №</TableHead>
              <TableHead>1 нед.</TableHead><TableHead>2 нед.</TableHead><TableHead>1 мес.</TableHead>
              <TableHead>Статус</TableHead>
              {isOwner && <TableHead></TableHead>}
            </TableRow></TableHeader>
            <TableBody>
              {(bikes ?? []).map((b: any) => (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-3">
                      {b.image_url ? <img src={b.image_url} alt="" className="h-10 w-10 rounded object-cover" /> : <div className="h-10 w-10 rounded bg-muted" />}
                      <span>{b.model}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{b.serial_number ?? "—"}</TableCell>
                  <TableCell>{fmtMoney(b.price_week_1)}</TableCell>
                  <TableCell>{fmtMoney(b.price_week_2)}</TableCell>
                  <TableCell>{fmtMoney(b.price_month_1)}</TableCell>
                  <TableCell><Badge variant={variant(b.status) as any}>{bikeStatusLabel(b.status)}</Badge></TableCell>
                  {isOwner && (
                    <TableCell className="text-right space-x-1">
                      <EditBikeButton bike={b} onSaved={() => qc.invalidateQueries({ queryKey: ["bikes"] })} />
                      <Button size="icon" variant="ghost" onClick={() => remove(b.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {(bikes ?? []).length === 0 && <TableRow><TableCell colSpan={isOwner ? 7 : 6} className="text-center text-muted-foreground py-8">Парк пуст</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function EditBikeButton({ bike, onSaved }: { bike: any; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [model, setModel] = useState(bike.model);
  const [serial, setSerial] = useState(bike.serial_number ?? "");
  const [pw1, setPw1] = useState(String(bike.price_week_1));
  const [pw2, setPw2] = useState(String(bike.price_week_2));
  const [pm1, setPm1] = useState(String(bike.price_month_1));
  const [status, setStatus] = useState(bike.status);
  const [imageUrl, setImageUrl] = useState<string | null>(bike.image_url ?? null);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const { error } = await supabase.from("bikes").update({
      model, serial_number: serial || null, image_url: imageUrl, status,
      price_week_1: Number(pw1) || 0, price_week_2: Number(pw2) || 0, price_month_1: Number(pm1) || 0,
    }).eq("id", bike.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Сохранено"); setOpen(false); onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="icon" variant="ghost"><Pencil className="h-4 w-4" /></Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Редактировать велосипед</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-2"><Label>Фото</Label><ImageUpload value={imageUrl} onChange={setImageUrl} folder="bikes" /></div>
          <div className="space-y-2"><Label>Модель</Label><Input value={model} onChange={(e) => setModel(e.target.value)} required /></div>
          <div className="space-y-2"><Label>Серийный номер</Label><Input value={serial} onChange={(e) => setSerial(e.target.value)} /></div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-2"><Label>1 нед., ₽</Label><Input type="number" value={pw1} onChange={(e) => setPw1(e.target.value)} /></div>
            <div className="space-y-2"><Label>2 нед., ₽</Label><Input type="number" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
            <div className="space-y-2"><Label>1 мес., ₽</Label><Input type="number" value={pm1} onChange={(e) => setPm1(e.target.value)} /></div>
          </div>
          <div className="space-y-2">
            <Label>Статус</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as any)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="available">Доступен</SelectItem>
                <SelectItem value="rented">В аренде</SelectItem>
                <SelectItem value="maintenance">В ремонте</SelectItem>
                <SelectItem value="retired">Списан</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "..." : "Сохранить"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
