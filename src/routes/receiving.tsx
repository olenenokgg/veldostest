import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";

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
  const [zoomImg, setZoomImg] = useState<string | null>(null);


  const { data: products } = useQuery({
    queryKey: ["products-receiving", locationId ?? cityId, cityLocationIds.join(",")],
    queryFn: async () => {
      let q = (supabase.from("products") as any).select("*").is("deleted_at", null).order("name");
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
        .select("*, product:products(name,sku,location_id,image_url,images)")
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

  const groups = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const r of receipts ?? []) {
      const key = new Date(r.created_at).toLocaleDateString("ru-RU");
      const arr = map.get(key) ?? [];
      arr.push(r);
      map.set(key, arr);
    }
    return Array.from(map.entries()).map(([date, items]) => {
      const times = items.map((r: any) =>
        new Date(r.created_at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }),
      );
      const first = times[0];
      const last = times[times.length - 1];
      return {
        date,
        time: first === last ? first : `${last}–${first}`,
        items,
        totalQty: items.reduce((s: number, r: any) => s + (Number(r.qty) || 0), 0),
      };
    });
  }, [receipts]);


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
                onZoom={setZoomImg}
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
                <TableHead>Фото</TableHead>
                <TableHead>Товар</TableHead>
                <TableHead>Кол-во</TableHead>
                <TableHead>Себестоимость (за ед.)</TableHead>
                <TableHead>Заметка</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.length === 0 && (
                <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Приёмок пока нет</TableCell></TableRow>
              )}
              {groups.map((g) => (
                <Fragment key={g.date}>
                  {g.items.map((r: any, i: number) => {
                    const img = r.product?.image_url ?? (Array.isArray(r.product?.images) ? r.product.images[0] : null) ?? null;
                    return (
                      <TableRow key={r.id} className={i === 0 ? "border-t-2 border-border" : ""}>
                        {i === 0 && (
                          <TableCell rowSpan={g.items.length} className="align-top whitespace-nowrap py-3">
                            <div className="font-medium">{g.date}</div>
                            <div className="text-xs text-muted-foreground mt-1">{g.time}</div>
                            <div className="text-xs text-muted-foreground mt-2">{g.items.length} поз. · +{g.totalQty} шт.</div>
                          </TableCell>
                        )}
                        <TableCell>
                          {img ? (
                            <button type="button" onClick={() => setZoomImg(img)} title="Увеличить">
                              <img src={img} alt="" className="h-10 w-10 rounded object-cover hover:opacity-80 transition" />
                            </button>
                          ) : (
                            <div className="h-10 w-10 rounded bg-muted" />
                          )}
                        </TableCell>
                        <TableCell>{r.product?.name ?? "—"}{r.product?.sku ? ` · ${r.product.sku}` : ""}</TableCell>
                        <TableCell>+{r.qty}</TableCell>
                        <TableCell>{r.cost != null ? fmtMoney(r.cost) : "—"}</TableCell>
                        <TableCell className="text-muted-foreground">{r.note ?? ""}</TableCell>
                      </TableRow>
                    );
                  })}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={!!zoomImg} onOpenChange={(v) => !v && setZoomImg(null)}>
        <DialogContent className="max-w-4xl p-2 bg-transparent border-0 shadow-none">
          {zoomImg && (
            <img src={zoomImg} alt="" className="w-full h-auto max-h-[85vh] object-contain rounded" />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}


type Line = { qty: string; cost: string };

function ReceiveForm({ products, userId, onDone, onZoom }: { products: any[]; userId: string; onDone: () => void; onZoom: (url: string) => void }) {
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return products;
    return products.filter((p) =>
      (p.name ?? "").toLowerCase().includes(s) || (p.sku ?? "").toLowerCase().includes(s)
    );
  }, [products, search]);

  const toggle = (id: string) => {
    setLines((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = { qty: "1", cost: "" };
      return next;
    });
  };

  const updateLine = (id: string, field: keyof Line, value: string) => {
    setLines((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  };

  const selectedIds = Object.keys(lines);

  const submit = async () => {
    if (selectedIds.length === 0) return toast.error("Выберите хотя бы один товар");
    const rows: { id: string; qty: number; cost: number | null; stock: number }[] = [];
    for (const id of selectedIds) {
      const l = lines[id];
      const qtyNum = Math.floor(Number(l.qty));
      if (!qtyNum || qtyNum <= 0) return toast.error("Количество должно быть больше 0");
      const p = products.find((x) => x.id === id);
      rows.push({
        id,
        qty: qtyNum,
        cost: l.cost.trim() ? Number(l.cost) : null,
        stock: Number(p?.stock ?? 0),
      });
    }
    setBusy(true);
    try {
      const { error: insErr } = await (supabase as any).from("product_receipts").insert(
        rows.map((r) => ({
          product_id: r.id,
          qty: r.qty,
          cost: r.cost,
          note: note.trim() || null,
          created_by: userId,
        }))
      );
      if (insErr) throw insErr;
      for (const r of rows) {
        const { error: upErr } = await (supabase.from("products") as any)
          .update({ stock: r.stock + r.qty })
          .eq("id", r.id);
        if (upErr) throw upErr;
      }
      const total = rows.reduce((s, r) => s + r.qty, 0);
      toast.success(`Принято позиций: ${rows.length} · всего +${total} шт.`);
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
        <Label>Поиск товара</Label>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Название или артикул…" />
      </div>
      <div className="border rounded-md max-h-[320px] overflow-y-auto divide-y">
        {filtered.length === 0 && (
          <div className="p-4 text-center text-sm text-muted-foreground">Ничего не найдено</div>
        )}
        {filtered.map((p) => {
          const line = lines[p.id];
          const checked = !!line;
          const img = p.image_url ?? (Array.isArray(p.images) ? p.images[0] : null) ?? null;
          return (
            <div key={p.id} className="p-2 space-y-2">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(p.id)}
                  className="mt-1"
                />
                {img ? (
                  <button
                    type="button"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); onZoom(img); }}
                    className="shrink-0"
                    title="Увеличить"
                  >
                    <img src={img} alt="" className="h-10 w-10 rounded object-cover hover:opacity-80 transition" />
                  </button>
                ) : (
                  <div className="h-10 w-10 rounded bg-muted shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">
                    {p.name}{p.sku ? ` · ${p.sku}` : ""}
                  </div>
                  <div className="text-xs text-muted-foreground">остаток: {p.stock ?? 0}</div>
                </div>
              </label>
              {checked && (
                <div className="grid grid-cols-2 gap-2 pl-6">
                  <div className="space-y-1">
                    <Label className="text-xs">Количество</Label>
                    <Input
                      type="number"
                      min={1}
                      value={line.qty}
                      onChange={(e) => updateLine(p.id, "qty", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Себестоимость за ед. (₽)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={line.cost}
                      onChange={(e) => updateLine(p.id, "cost", e.target.value)}
                      placeholder="—"
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="space-y-2">
        <Label>Заметка (общая для всех позиций)</Label>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Поставщик, накладная, комментарий…" />
      </div>
      <div className="flex items-center justify-between">
        <div className="text-sm text-muted-foreground">Выбрано: {selectedIds.length}</div>
        <Button onClick={submit} disabled={busy || selectedIds.length === 0}>
          {busy ? "Сохраняем…" : "Принять"}
        </Button>
      </div>
    </div>
  );
}

