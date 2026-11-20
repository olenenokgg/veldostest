import { PaymentPicker } from "@/components/payment-picker";
import { paymentFields, splitError, type PaymentSplit } from "@/lib/finance";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtMoney } from "@/lib/format";
import { Plus, ShoppingCart, Trash2, Pencil, Search, X, ArrowUp, ArrowDown, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { ImageUpload } from "@/components/image-upload";
import { MultiImageUpload } from "@/components/multi-image-upload";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/shop")({ component: () => <AppShell><ShopPage /></AppShell> });

function ShopPage() {
  const qc = useQueryClient();
  const { isOwner, isManager, isBoss } = useAuth();
  const canAddProduct = isOwner || isManager;
  const canEditStock = isOwner || isBoss;
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const noLocations = locations.length === 0;
  const [openNew, setOpenNew] = useState(false);
  const [openSell, setOpenSell] = useState<string | null>(null);
  const [openWriteoff, setOpenWriteoff] = useState<string | null>(null);
  const [zoomImg, setZoomImg] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const { data: products } = useQuery({
    queryKey: ["products", locationId ?? cityId, cityLocationIds.join(",")],
    queryFn: async () => {
      let q = (supabase.from("products") as any)
        .select("*")
        .is("deleted_at", null)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });
      if (locationId) q = q.eq("location_id", locationId);
      else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
      else return [];
      const { data, error } = await q;
      if (error) throw error; return data;
    },
  });

  const move = async (idx: number, dir: -1 | 1) => {
    const list = (products ?? []).slice();
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    const a = list[idx], b = list[j];
    const aOrder = a.sort_order ?? idx;
    const bOrder = b.sort_order ?? j;
    // Ensure distinct values if both are zero/equal
    const newA = bOrder === aOrder ? j : bOrder;
    const newB = bOrder === aOrder ? idx : aOrder;
    const { error } = await (supabase.from("products") as any).upsert([
      { id: a.id, sort_order: newA },
      { id: b.id, sort_order: newB },
    ]);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["products"] });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Склад</h1>
          <p className="text-muted-foreground mt-1">
            {noLocations ? "Сначала добавьте пункт выдачи" : "Товары и остатки выбранного пункта"}
          </p>
        </div>
        {canAddProduct && !noLocations && (
          <Dialog open={openNew} onOpenChange={setOpenNew}>
            <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" /> Новый товар</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Добавить товар</DialogTitle></DialogHeader>
              <NewProductForm defaultLocationId={locationId} onDone={() => { setOpenNew(false); qc.invalidateQueries({ queryKey: ["products"] }); }} />
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск по названию или артикулу…" className="pl-9" />
        {search && (
          <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              {canAddProduct && !search.trim() && <TableHead className="w-10"></TableHead>}
              <TableHead>Товар</TableHead><TableHead>Артикул</TableHead>
              {isOwner && <TableHead>Себест.</TableHead>}
              <TableHead>Цена</TableHead><TableHead>Остаток</TableHead><TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(products ?? []).map((p: any, idx: number) => {
                if (search.trim()) {
                  const s = search.trim().toLowerCase();
                  if (!((p.name ?? "").toLowerCase().includes(s) || (p.sku ?? "").toLowerCase().includes(s))) return null;
                }
                const noStock = p.stock === 0;
                const critical = p.stock > 0 && p.stock <= 1;
                const lowStock = p.stock > 1 && p.stock < 5;
                const rowCls = noStock || critical
                  ? "bg-red-50 dark:bg-red-950/30"
                  : lowStock ? "bg-orange-50 dark:bg-orange-950/30" : "";
                return (
                <TableRow key={p.id} className={rowCls}>
                  {canAddProduct && !search.trim() && (
                    <TableCell className="p-1">
                      <div className="flex flex-col">
                        <Button size="icon" variant="ghost" className="h-6 w-6" disabled={idx === 0} onClick={() => move(idx, -1)} title="Выше">
                          <ArrowUp className="h-3 w-3" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-6 w-6" disabled={idx === (products ?? []).length - 1} onClick={() => move(idx, 1)} title="Ниже">
                          <ArrowDown className="h-3 w-3" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-3">
                      {p.image_url ? (
                        <button type="button" onClick={() => setZoomImg(p.image_url)} className="shrink-0" title="Увеличить">
                          <img src={p.image_url} alt="" className="h-10 w-10 rounded object-cover hover:opacity-80 transition" />
                        </button>
                      ) : <div className="h-10 w-10 rounded bg-muted" />}
                      <span>{p.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{p.sku ?? "—"}</TableCell>
                  {isOwner && <TableCell>{fmtMoney(p.cost)}</TableCell>}
                  <TableCell>{fmtMoney(p.price)}</TableCell>
                  <TableCell>
                    <Badge
                      variant={noStock || critical ? "destructive" : lowStock ? "outline" : "secondary"}
                      className={lowStock ? "border-orange-500 text-orange-700 dark:text-orange-300" : ""}
                    >
                      {noStock ? "Нет в наличии" : critical ? `${p.stock} шт. — последний` : lowStock ? `${p.stock} шт. — заканчивается` : `${p.stock} шт.`}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right space-x-1 whitespace-nowrap">
                    <Button size="sm" variant="outline" disabled={p.stock === 0} onClick={() => setOpenSell(p.id)}>
                      <ShoppingCart className="h-4 w-4 mr-1" /> Продать
                    </Button>
                    {(isOwner || isBoss) && (
                      <Button size="sm" variant="outline" disabled={p.stock === 0} onClick={() => setOpenWriteoff(p.id)} title="Списать брак">
                        <AlertTriangle className="h-4 w-4 mr-1" /> Списать
                      </Button>
                    )}
                    {canAddProduct && (
                      <>
                        <EditProductButton product={p} canEditStock={canEditStock} onSaved={() => qc.invalidateQueries({ queryKey: ["products"] })} />
                      </>
                    )}
                    {(isOwner || isBoss) && (
                      <>
                        <Button size="icon" variant="ghost" onClick={async () => {
                          if (!confirm("Удалить товар?")) return;
                          const { error } = await (supabase.from("products") as any).update({ deleted_at: new Date().toISOString() }).eq("id", p.id);
                          if (error) return toast.error(error.message);
                          qc.invalidateQueries({ queryKey: ["products"] });
                          toast.success("Удалено");
                        }}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      </>
                    )}
                  </TableCell>
                </TableRow>
                );
              })}
              {(products ?? []).length === 0 && <TableRow><TableCell colSpan={isOwner ? 7 : 5} className="text-center text-muted-foreground py-8">Товаров нет</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={!!openSell} onOpenChange={(v) => !v && setOpenSell(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Продажа</DialogTitle></DialogHeader>
          {openSell && <SellForm product={(products ?? []).find((p: any) => p.id === openSell)} onDone={() => { setOpenSell(null); qc.invalidateQueries({ queryKey: ["products"] }); qc.invalidateQueries({ queryKey: ["dashboard-stats"] }); }} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!openWriteoff} onOpenChange={(v) => !v && setOpenWriteoff(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Списать брак / порчу</DialogTitle></DialogHeader>
          {openWriteoff && <WriteoffForm product={(products ?? []).find((p: any) => p.id === openWriteoff)} onDone={() => { setOpenWriteoff(null); qc.invalidateQueries({ queryKey: ["products"] }); }} />}
        </DialogContent>
      </Dialog>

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

function LocationPicker({ value, onChange }: { value: string | null; onChange: (v: string) => void }) {
  const { locations, cities } = useLocationCtx();
  return (
    <Select value={value ?? ""} onValueChange={onChange}>
      <SelectTrigger><SelectValue placeholder="Выберите пункт" /></SelectTrigger>
      <SelectContent>
        {locations.map((l) => {
          const city = cities.find((c) => c.id === l.city_id);
          return <SelectItem key={l.id} value={l.id}>{city?.name} · {l.name}</SelectItem>;
        })}
      </SelectContent>
    </Select>
  );
}

function NewProductForm({ defaultLocationId, onDone }: { defaultLocationId: string | null; onDone: () => void }) {
  const [name, setName] = useState(""); const [sku, setSku] = useState("");
  const [price, setPrice] = useState(""); const [cost, setCost] = useState(""); const [stock, setStock] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [locId, setLocId] = useState<string | null>(defaultLocationId);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locId) return toast.error("Выберите пункт выдачи");
    const { data: maxRow } = await (supabase.from("products") as any)
      .select("sort_order")
      .eq("location_id", locId)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextOrder = (maxRow?.sort_order ?? 0) + 1;
    const cover = imageUrl ?? images[0] ?? null;
    const { error } = await (supabase.from("products") as any).insert({
      name, sku: sku || null, image_url: cover, images: images as any,
      price: Number(price) || 0, cost: Number(cost) || 0, stock: Number(stock) || 0,
      location_id: locId, sort_order: nextOrder,
    });
    if (error) return toast.error(error.message);
    toast.success("Добавлено"); onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-2"><Label>Главное фото</Label><ImageUpload value={imageUrl} onChange={setImageUrl} folder="products" /></div>
      <div className="space-y-2"><Label>Дополнительные фото</Label><MultiImageUpload value={images} onChange={setImages} folder="products" /></div>
      <div className="space-y-2"><Label>Название</Label><Input value={name} onChange={(e) => setName(e.target.value)} required /></div>
      <div className="space-y-2"><Label>Пункт выдачи</Label><LocationPicker value={locId} onChange={setLocId} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Артикул</Label><Input value={sku} onChange={(e) => setSku(e.target.value)} /></div>
        <div className="space-y-2"><Label>Остаток</Label><Input type="number" value={stock} onChange={(e) => setStock(e.target.value)} required /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Себест.</Label><Input type="number" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} /></div>
        <div className="space-y-2"><Label>Цена</Label><Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required /></div>
      </div>
      <Button type="submit" className="w-full">Сохранить</Button>
    </form>
  );
}

const SHOP_PAYMENT_SOURCES = [
  { value: "yandex_pro", label: "Яндекс.Про (−5%)" },
  { value: "qr", label: "QR (−0.8%)" },
  { value: "card", label: "Банковская карта (−2.3%)" },
  { value: "cash", label: "Наличные" },
];

function SellForm({ product, onDone }: { product: any; onDone: () => void }) {
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState(String(product?.price ?? ""));
  const [total, setTotal] = useState(String(product?.price ?? ""));
  const [paymentSource, setPaymentSource] = useState("cash");
  const [paymentSplits, setPaymentSplits] = useState<PaymentSplit[]>([]);

  const onQty = (v: string) => {
    setQty(v);
    const q = Number(v) || 0, p = Number(price) || 0;
    setTotal(String(q * p));
  };
  const onPrice = (v: string) => {
    setPrice(v);
    const q = Number(qty) || 0, p = Number(v) || 0;
    setTotal(String(q * p));
  };
  const onTotal = (v: string) => {
    setTotal(v);
    const q = Number(qty) || 0, t = Number(v) || 0;
    if (q > 0) setPrice(String(Math.round((t / q) * 100) / 100));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = Number(qty), t = Number(total) || 0;
    const unit = q > 0 ? t / q : 0;
    const splitErr = splitError(paymentSource, paymentSplits, t);
    if (splitErr) return toast.error(splitErr);
    const { error } = await (supabase.from("product_sales") as any).insert({
      product_id: product.id, quantity: q, unit_price: unit, total: t,
      ...paymentFields(paymentSource, paymentSplits),
    });
    if (error) return toast.error(error.message);
    toast.success("Продажа учтена"); onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="text-sm text-muted-foreground">{product?.name} · остаток {product?.stock} шт.</div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Кол-во</Label><Input type="number" min={1} max={product?.stock} value={qty} onChange={(e) => onQty(e.target.value)} required /></div>
        <div className="space-y-2"><Label>Цена за шт.</Label><Input type="number" step="0.01" value={price} onChange={(e) => onPrice(e.target.value)} required /></div>
      </div>
      <div className="space-y-2">
        <Label>Итоговая сумма</Label>
        <Input type="number" step="0.01" value={total} onChange={(e) => onTotal(e.target.value)} required />
      </div>
      <div className="space-y-2">
        <Label>Способ оплаты</Label>
        <PaymentPicker value={paymentSource} splits={paymentSplits} total={Number(total) || 0}
          sources={SHOP_PAYMENT_SOURCES.map((s) => s.value)}
          onChange={(v, sp) => { setPaymentSource(v); setPaymentSplits(sp); }} />
      </div>
      <div className="text-right text-sm">Итого: <span className="font-bold">{fmtMoney(Number(total) || 0)}</span></div>
      <Button type="submit" className="w-full">Продать</Button>
    </form>
  );
}



function WriteoffForm({ product, onDone }: { product: any; onDone: () => void }) {
  const [qty, setQty] = useState("1");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = Number(qty);
    if (!q || q < 1) return toast.error("Укажите количество");
    if (q > Number(product?.stock ?? 0)) return toast.error("Больше, чем на складе");
    setBusy(true);
    const { error } = await (supabase.from("product_writeoffs") as any).insert({
      product_id: product.id, qty: q, reason: reason || null,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Списано"); onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="text-sm text-muted-foreground">{product?.name} · остаток {product?.stock} шт.</div>
      <div className="space-y-2"><Label>Кол-во к списанию</Label><Input type="number" min={1} max={product?.stock} value={qty} onChange={(e) => setQty(e.target.value)} required /></div>
      <div className="space-y-2"><Label>Причина (опц.)</Label><Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Брак, повреждение мастером, утеря…" /></div>
      <Button type="submit" variant="destructive" className="w-full" disabled={busy}>{busy ? "..." : "Списать"}</Button>
    </form>
  );
}

function EditProductButton({ product, canEditStock, onSaved }: { product: any; canEditStock: boolean; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(product.name);
  const [sku, setSku] = useState(product.sku ?? "");
  const [price, setPrice] = useState(String(product.price));
  const [cost, setCost] = useState(String(product.cost));
  const [stock, setStock] = useState(String(product.stock));
  const [imageUrl, setImageUrl] = useState<string | null>(product.image_url ?? null);
  const [images, setImages] = useState<string[]>(Array.isArray(product.images) ? product.images : []);
  const [locId, setLocId] = useState<string | null>(product.location_id ?? null);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const cover = imageUrl ?? images[0] ?? null;
    const { error } = await (supabase.from("products") as any).update({
      name, sku: sku || null, image_url: cover, images: images as any,
      price: Number(price) || 0, cost: Number(cost) || 0,
      ...(canEditStock ? { stock: Number(stock) || 0 } : {}),
      location_id: locId,
    }).eq("id", product.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Сохранено"); setOpen(false); onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="icon" variant="ghost"><Pencil className="h-4 w-4" /></Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Редактировать товар</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-2"><Label>Главное фото</Label><ImageUpload value={imageUrl} onChange={setImageUrl} folder="products" /></div>
          <div className="space-y-2"><Label>Дополнительные фото</Label><MultiImageUpload value={images} onChange={setImages} folder="products" /></div>
          <div className="space-y-2"><Label>Название</Label><Input value={name} onChange={(e) => setName(e.target.value)} required /></div>
          <div className="space-y-2"><Label>Пункт выдачи</Label><LocationPicker value={locId} onChange={setLocId} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Артикул</Label><Input value={sku} onChange={(e) => setSku(e.target.value)} /></div>
            {canEditStock && <div className="space-y-2"><Label>Остаток</Label><Input type="number" value={stock} onChange={(e) => setStock(e.target.value)} required /></div>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Себест.</Label><Input type="number" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} /></div>
            <div className="space-y-2"><Label>Цена</Label><Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required /></div>
          </div>
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "..." : "Сохранить"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
