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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtMoney } from "@/lib/format";
import { Plus, ShoppingCart, Trash2, Pencil, Search, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { ImageUpload } from "@/components/image-upload";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/shop")({ component: () => <AppShell><ShopPage /></AppShell> });

function ShopPage() {
  const qc = useQueryClient();
  const { isOwner } = useAuth();
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const noLocations = locations.length === 0;
  const [openNew, setOpenNew] = useState(false);
  const [openSell, setOpenSell] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const { data: products } = useQuery({
    queryKey: ["products", locationId ?? cityId, cityLocationIds.join(",")],
    queryFn: async () => {
      let q = (supabase.from("products") as any).select("*").order("name");
      if (locationId) q = q.eq("location_id", locationId);
      else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
      else return [];
      const { data, error } = await q;
      if (error) throw error; return data;
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Склад</h1>
          <p className="text-muted-foreground mt-1">
            {noLocations ? "Сначала добавьте пункт выдачи" : "Товары и остатки выбранного пункта"}
          </p>
        </div>
        {isOwner && !noLocations && (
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
              <TableHead>Товар</TableHead><TableHead>Артикул</TableHead>
              {isOwner && <TableHead>Себест.</TableHead>}
              <TableHead>Цена</TableHead><TableHead>Остаток</TableHead><TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(products ?? []).filter((p: any) => {
                if (!search.trim()) return true;
                const s = search.trim().toLowerCase();
                return (p.name ?? "").toLowerCase().includes(s) || (p.sku ?? "").toLowerCase().includes(s);
              }).map((p: any) => {
                const noStock = p.stock === 0;
                const critical = p.stock > 0 && p.stock <= 1;
                const lowStock = p.stock > 1 && p.stock < 5;
                const rowCls = noStock || critical
                  ? "bg-red-50 dark:bg-red-950/30"
                  : lowStock ? "bg-orange-50 dark:bg-orange-950/30" : "";
                return (
                <TableRow key={p.id} className={rowCls}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-3">
                      {p.image_url ? <img src={p.image_url} alt="" className="h-10 w-10 rounded object-cover" /> : <div className="h-10 w-10 rounded bg-muted" />}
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
                  <TableCell className="text-right space-x-1">
                    <Button size="sm" variant="outline" disabled={p.stock === 0} onClick={() => setOpenSell(p.id)}>
                      <ShoppingCart className="h-4 w-4 mr-1" /> Продать
                    </Button>
                    {isOwner && (
                      <>
                        <EditProductButton product={p} onSaved={() => qc.invalidateQueries({ queryKey: ["products"] })} />
                        <Button size="icon" variant="ghost" onClick={async () => {
                          if (!confirm("Удалить товар?")) return;
                          const { error } = await supabase.from("products").delete().eq("id", p.id);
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
              {(products ?? []).length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Товаров нет</TableCell></TableRow>}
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
  const [locId, setLocId] = useState<string | null>(defaultLocationId);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locId) return toast.error("Выберите пункт выдачи");
    const { error } = await (supabase.from("products") as any).insert({
      name, sku: sku || null, image_url: imageUrl,
      price: Number(price) || 0, cost: Number(cost) || 0, stock: Number(stock) || 0,
      location_id: locId,
    });
    if (error) return toast.error(error.message);
    toast.success("Добавлено"); onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-2"><Label>Фото</Label><ImageUpload value={imageUrl} onChange={setImageUrl} folder="products" /></div>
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

function SellForm({ product, onDone }: { product: any; onDone: () => void }) {
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState(String(product?.price ?? ""));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = Number(qty), p = Number(price);
    const { error } = await supabase.from("product_sales").insert({
      product_id: product.id, quantity: q, unit_price: p, total: q * p,
    });
    if (error) return toast.error(error.message);
    toast.success("Продажа учтена"); onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="text-sm text-muted-foreground">{product?.name} · остаток {product?.stock} шт.</div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Кол-во</Label><Input type="number" min={1} max={product?.stock} value={qty} onChange={(e) => setQty(e.target.value)} required /></div>
        <div className="space-y-2"><Label>Цена за шт.</Label><Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required /></div>
      </div>
      <div className="text-right text-sm">Итого: <span className="font-bold">{fmtMoney((Number(qty) || 0) * (Number(price) || 0))}</span></div>
      <Button type="submit" className="w-full">Продать</Button>
    </form>
  );
}

function EditProductButton({ product, onSaved }: { product: any; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(product.name);
  const [sku, setSku] = useState(product.sku ?? "");
  const [price, setPrice] = useState(String(product.price));
  const [cost, setCost] = useState(String(product.cost));
  const [stock, setStock] = useState(String(product.stock));
  const [imageUrl, setImageUrl] = useState<string | null>(product.image_url ?? null);
  const [locId, setLocId] = useState<string | null>(product.location_id ?? null);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const { error } = await (supabase.from("products") as any).update({
      name, sku: sku || null, image_url: imageUrl,
      price: Number(price) || 0, cost: Number(cost) || 0, stock: Number(stock) || 0,
      location_id: locId,
    }).eq("id", product.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Сохранено"); setOpen(false); onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="icon" variant="ghost"><Pencil className="h-4 w-4" /></Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Редактировать товар</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-2"><Label>Фото</Label><ImageUpload value={imageUrl} onChange={setImageUrl} folder="products" /></div>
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
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "..." : "Сохранить"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
