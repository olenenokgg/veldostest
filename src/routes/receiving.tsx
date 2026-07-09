import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtMoney } from "@/lib/format";
import { PackagePlus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/receiving")({ component: () => <AppShell><ReceivingPage /></AppShell> });

function ReceivingPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const noLocations = locations.length === 0;
  const [open, setOpen] = useState(false);

  const { data: products } = useQuery({
    queryKey: ["products-receiving", locationId ?? cityId, cityLocationIds.join(",")],
    queryFn: async () => {
      let q = (supabase.from("products") as any).select("*").order("name");
      if (locationId) q = q.eq("location_id", locationId);
      else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
      else return [];
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });

  const { data: receipts } = useQuery({
    queryKey: ["product-receipts", locationId ?? cityId, cityLocationIds.join(",")],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("product_receipts")
        .select("*, product:products(name,sku,location_id)")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []).filter((r: any) => {
        if (locationId) return r.product?.location_id === locationId;
        if (cityLocationIds.length > 0) return cityLocationIds.includes(r.product?.location_id);
        return true;
      });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Приёмка</h1>
          <p className="text-muted-foreground mt-1">
            {noLocations ? "Сначала добавьте пункт выдачи" : "Добавляйте поступления товара — остатки на складе увеличатся автоматически"}
          </p>
        </div>
        {!noLocations && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><PackagePlus className="h-4 w-4 mr-2" /> Новая приёмка</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Приёмка товара</DialogTitle></DialogHeader>
              <ReceiveForm
                products={products ?? []}
                userId={user?.id ?? ""}
                onDone={() => {
                  setOpen(false);
                  qc.invalidateQueries({ queryKey: ["product-receipts"] });
                  qc.invalidateQueries({ queryKey: ["products"] });
                  qc.invalidateQueries({ queryKey: ["products-receiving"] });
                }}
              />
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Дата</TableHead>
                <TableHead>Товар</TableHead>
                <TableHead>Кол-во</TableHead>
                <TableHead>Себестоимость (за ед.)</TableHead>
                <TableHead>Заметка</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(receipts ?? []).length === 0 && (
                <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">Приёмок пока нет</TableCell></TableRow>
              )}
              {(receipts ?? []).map((r: any) => (
                <TableRow key={r.id}>
                  <TableCell>{new Date(r.created_at).toLocaleString("ru-RU")}</TableCell>
                  <TableCell>{r.product?.name ?? "—"}{r.product?.sku ? ` · ${r.product.sku}` : ""}</TableCell>
                  <TableCell>+{r.qty}</TableCell>
                  <TableCell>{r.cost != null ? fmtMoney(r.cost) : "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{r.note ?? ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function ReceiveForm({ products, userId, onDone }: { products: any[]; userId: string; onDone: () => void }) {
  const [productId, setProductId] = useState<string>("");
  const [qty, setQty] = useState("1");
  const [cost, setCost] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const selected = useMemo(() => products.find((p) => p.id === productId), [products, productId]);

  const submit = async () => {
    if (!productId) return toast.error("Выберите товар");
    const qtyNum = Math.floor(Number(qty));
    if (!qtyNum || qtyNum <= 0) return toast.error("Количество должно быть больше 0");
    setBusy(true);
    try {
      const { error: insErr } = await (supabase as any).from("product_receipts").insert({
        product_id: productId,
        qty: qtyNum,
        cost: cost.trim() ? Number(cost) : null,
        note: note.trim() || null,
        created_by: userId,
      });
      if (insErr) throw insErr;
      const newStock = Number(selected?.stock ?? 0) + qtyNum;
      const { error: upErr } = await (supabase.from("products") as any).update({ stock: newStock }).eq("id", productId);
      if (upErr) throw upErr;
      toast.success(`Принято: +${qtyNum} шт.`);
      onDone();
    } catch (e: any) {
      toast.error(e.message ?? "Ошибка");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label>Товар</Label>
        <Select value={productId} onValueChange={setProductId}>
          <SelectTrigger><SelectValue placeholder="Выберите товар" /></SelectTrigger>
          <SelectContent>
            {products.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}{p.sku ? ` · ${p.sku}` : ""} (остаток: {p.stock ?? 0})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label>Количество</Label>
          <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Себестоимость за ед. (₽, необязательно)</Label>
          <Input type="number" min={0} value={cost} onChange={(e) => setCost(e.target.value)} placeholder="—" />
        </div>
      </div>
      <div className="space-y-2">
        <Label>Заметка</Label>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Поставщик, накладная, комментарий…" />
      </div>
      <div className="flex justify-end">
        <Button onClick={submit} disabled={busy}>{busy ? "Сохраняем…" : "Принять"}</Button>
      </div>
    </div>
  );
}
