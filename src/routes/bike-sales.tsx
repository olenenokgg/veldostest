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
import { Plus, ShoppingCart, Trash2, Pencil, Search, X, ArrowUp, ArrowDown , FileText } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { ImageUpload } from "@/components/image-upload";
import { MultiImageUpload } from "@/components/multi-image-upload";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/bike-sales")({
  head: () => ({ meta: [
    { title: "Продажа велосипедов — Veldos" },
    { name: "description", content: "Продажа велосипедов Veldos и договоры купли-продажи с актами передачи." },
    { property: "og:title", content: "Продажа велосипедов — Veldos" },
    { property: "og:description", content: "Продажа велосипедов Veldos и договоры купли-продажи с актами передачи." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppShell><BikeSalesPage /></AppShell>,
});

function BikeSalesPage() {
  const qc = useQueryClient();
  const { isOwner } = useAuth();
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const noLocations = locations.length === 0;
  const [openNew, setOpenNew] = useState(false);
  const [openQuick, setOpenQuick] = useState(false);
  const [openSell, setOpenSell] = useState<string | null>(null);
  const [zoomImg, setZoomImg] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const { data: items } = useQuery({
    queryKey: ["sale_bikes", locationId ?? cityId, cityLocationIds.join(",")],
    queryFn: async () => {
      let q = (supabase.from("sale_bikes") as any)
        .select("*")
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
    const list = (items ?? []).slice();
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    const a = list[idx], b = list[j];
    const aOrder = a.sort_order ?? idx;
    const bOrder = b.sort_order ?? j;
    const newA = bOrder === aOrder ? j : bOrder;
    const newB = bOrder === aOrder ? idx : aOrder;
    const { error } = await (supabase.from("sale_bikes") as any).upsert([
      { id: a.id, sort_order: newA },
      { id: b.id, sort_order: newB },
    ]);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["sale_bikes"] });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Продажа велосипедов</h1>
          <p className="text-muted-foreground mt-1">
            {noLocations ? "Сначала добавьте пункт выдачи" : "Заполните данные — получите договор с актом"}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
        {!noLocations && (locationId || cityLocationIds[0]) && (
          <Dialog open={openQuick} onOpenChange={setOpenQuick}>
            <DialogTrigger asChild><Button><FileText className="h-4 w-4 mr-1" /> Продать</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Продажа с договором</DialogTitle></DialogHeader>
              {openQuick && <SellForm item={{ id: null, name: "", price: "", location_id: locationId ?? cityLocationIds[0] }} onDone={() => setOpenQuick(false)} />}
            </DialogContent>
          </Dialog>
        )}
        </div>
      </div>


      <SaleContractsArchive locationIds={locationId ? [locationId] : cityLocationIds} canDelete={isOwner} />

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

function NewForm({ defaultLocationId, onDone }: { defaultLocationId: string | null; onDone: () => void }) {
  const [name, setName] = useState(""); const [sku, setSku] = useState("");
  const [price, setPrice] = useState(""); const [cost, setCost] = useState(""); const [stock, setStock] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [locId, setLocId] = useState<string | null>(defaultLocationId);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locId) return toast.error("Выберите пункт выдачи");
    const { data: maxRow } = await (supabase.from("sale_bikes") as any)
      .select("sort_order").eq("location_id", locId)
      .order("sort_order", { ascending: false }).limit(1).maybeSingle();
    const nextOrder = (maxRow?.sort_order ?? 0) + 1;
    const cover = imageUrl ?? images[0] ?? null;
    const { error } = await (supabase.from("sale_bikes") as any).insert({
      name, sku: sku || null, image_url: cover, images: images as any,
      price: Number(price) || 0, cost: Number(cost) || 0, stock: Number(stock) || 0,
      location_id: locId, sort_order: nextOrder,
    });
    if (error) return toast.error(error.message);
    toast.success("Добавлено"); onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-2"><Label>Главное фото</Label><ImageUpload value={imageUrl} onChange={setImageUrl} folder="sale-bikes" /></div>
      <div className="space-y-2"><Label>Дополнительные фото</Label><MultiImageUpload value={images} onChange={setImages} folder="sale-bikes" /></div>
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

function SellForm({ item, onDone }: { item: any; onDone: () => void }) {
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState(String(item?.price ?? ""));
  const qc = useQueryClient();
  const [withContract, setWithContract] = useState(true);
  const [busy, setBusy] = useState(false);
  const [c, setC] = useState({
    number: "", buyerName: "", passportSeries: "", passportIssuedBy: "", passportIssuedDate: "",
    registrationAddress: "", phone: "", email: "",
    model: item?.name ?? "", frame: "", motor: "", battery: "", color: "", year: "",
    equipment: "Зарядное устройство, ключи, документы",
    documents: "Инструкция/Паспорт изделия, Гарантийный талон",
  });
  const set = (k: keyof typeof c) => (e: React.ChangeEvent<HTMLInputElement>) => setC((s) => ({ ...s, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = Number(qty), p = Number(price);
    if ((withContract || !item.id) && !c.buyerName.trim()) return toast.error("Укажите ФИО покупателя");
    setBusy(true);
    if (item.id) {
      const { error } = await (supabase.from("sale_bike_sales") as any).insert({
        sale_bike_id: item.id, quantity: q, unit_price: p, total: q * p,
      });
      if (error) { setBusy(false); return toast.error(error.message); }
    }
    if (withContract || !item.id) {
      try {
        const { buildSaleContractPdfBlob } = await import("@/lib/sale-contract-pdf");
        const { overridesForLocation, cityNameForLocation } = await import("@/lib/contract-templates");
        const { DEFAULT_LESSOR } = await import("@/lib/contract-pdf");
        const ov = await overridesForLocation(item.location_id);
        const city = await cityNameForLocation(item.location_id);
        const payload = { ...c, city, date: new Date().toISOString() as any, amount: q * p, seller: ov.lessor ?? DEFAULT_LESSOR };
        const { error: aErr } = await (supabase.from("sale_contracts") as any).insert({
          location_id: item.location_id, sale_bike_id: item.id || null, number: c.number || null,
          buyer_name: c.buyerName, amount: q * p, data: payload,
        });
        if (aErr) toast.error("Договор не сохранён в архив: " + aErr.message);
        const blob = await buildSaleContractPdfBlob(payload);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Договор купли-продажи ${c.number || ""} ${c.buyerName}.pdf`.replace(/\s+/g, " ").trim();
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      } catch (err: any) {
        toast.error("Продажа учтена, но договор не сформировался: " + (err?.message ?? ""));
      }
    }
    setBusy(false);
    qc.invalidateQueries({ queryKey: ["sale_contracts"] });
    toast.success("Продажа учтена"); onDone();
  };
  const F = (label: string, k: keyof typeof c, type = "text") => (
    <div className="space-y-1"><Label className="text-xs">{label}</Label><Input type={type} value={c[k]} onChange={set(k)} /></div>
  );
  return (
    <form onSubmit={submit} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
      {item?.id && <div className="text-sm text-muted-foreground">{item?.name} · остаток {item?.stock} шт.</div>}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Кол-во</Label><Input type="number" min={1} max={item?.id ? item?.stock : undefined} value={qty} onChange={(e) => setQty(e.target.value)} required /></div>
        <div className="space-y-2"><Label>Цена за шт.</Label><Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required /></div>
      </div>
      <div className="text-right text-sm">Итого: <span className="font-bold">{fmtMoney((Number(qty) || 0) * (Number(price) || 0))}</span></div>
      {item?.id && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={withContract} onChange={(e) => setWithContract(e.target.checked)} />
          Оформить договор купли-продажи
        </label>
      )}
      {(withContract || !item?.id) && (
        <div className="space-y-3 border rounded-md p-3">
          <div className="font-medium text-sm">Покупатель</div>
          <div className="grid grid-cols-2 gap-3">
            {F("№ договора", "number")}
            {F("ФИО покупателя", "buyerName")}
            {F("Паспорт (серия и номер)", "passportSeries")}
            {F("Дата выдачи", "passportIssuedDate", "date")}
          </div>
          {F("Кем выдан", "passportIssuedBy")}
          {F("Адрес регистрации", "registrationAddress")}
          <div className="grid grid-cols-2 gap-3">
            {F("Телефон", "phone")}
            {F("Эл. почта", "email")}
          </div>
          <div className="font-medium text-sm pt-2">Велосипед</div>
          <div className="grid grid-cols-2 gap-3">
            {F("Марка, модель", "model")}
            {F("Рама (номер / материал)", "frame")}
            {F("Мотор (мощность / производитель)", "motor")}
            {F("АКБ (тип, ёмкость, количество, номера)", "battery")}
            {F("Цвет", "color")}
            {F("Год выпуска", "year")}
          </div>
          {F("Комплектация", "equipment")}
          {F("Документы, передаваемые с товаром (для акта)", "documents")}
        </div>
      )}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "..." : (withContract || !item?.id) ? "Продать и скачать договор с актом" : "Продать"}</Button>
    </form>
  );
}

function EditBtn({ item, onSaved }: { item: any; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(item.name);
  const [sku, setSku] = useState(item.sku ?? "");
  const [price, setPrice] = useState(String(item.price));
  const [cost, setCost] = useState(String(item.cost));
  const [stock, setStock] = useState(String(item.stock));
  const [imageUrl, setImageUrl] = useState<string | null>(item.image_url ?? null);
  const [images, setImages] = useState<string[]>(Array.isArray(item.images) ? item.images : []);
  const [locId, setLocId] = useState<string | null>(item.location_id ?? null);
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const cover = imageUrl ?? images[0] ?? null;
    const { error } = await (supabase.from("sale_bikes") as any).update({
      name, sku: sku || null, image_url: cover, images: images as any,
      price: Number(price) || 0, cost: Number(cost) || 0, stock: Number(stock) || 0,
      location_id: locId,
    }).eq("id", item.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Сохранено"); setOpen(false); onSaved();
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="icon" variant="ghost"><Pencil className="h-4 w-4" /></Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Редактировать</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-2"><Label>Главное фото</Label><ImageUpload value={imageUrl} onChange={setImageUrl} folder="sale-bikes" /></div>
          <div className="space-y-2"><Label>Дополнительные фото</Label><MultiImageUpload value={images} onChange={setImages} folder="sale-bikes" /></div>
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

function EditContractBtn({ row, onSaved }: { row: any; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const d = row.data ?? {};
  const [c, setC] = useState({
    number: row.number ?? d.number ?? "", buyerName: row.buyer_name ?? d.buyerName ?? "",
    passportSeries: d.passportSeries ?? "", passportIssuedBy: d.passportIssuedBy ?? "", passportIssuedDate: d.passportIssuedDate ?? "",
    registrationAddress: d.registrationAddress ?? "", phone: d.phone ?? "", email: d.email ?? "",
    model: d.model ?? "", frame: d.frame ?? "", motor: d.motor ?? "", battery: d.battery ?? "", color: d.color ?? "", year: d.year ?? "",
    equipment: d.equipment ?? "", documents: d.documents ?? "",
    amount: String(row.amount ?? d.amount ?? ""),
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof c) => (e: React.ChangeEvent<HTMLInputElement>) => setC((s) => ({ ...s, [k]: e.target.value }));
  const F = (label: string, k: keyof typeof c, type = "text") => (
    <div className="space-y-1"><Label className="text-xs">{label}</Label><Input type={type} value={c[k]} onChange={set(k)} /></div>
  );
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c.buyerName.trim()) return toast.error("Укажите ФИО покупателя");
    setBusy(true);
    try {
      const { cityNameForLocation } = await import("@/lib/contract-templates");
      const city = d.city || await cityNameForLocation(row.location_id);
      const payload = { ...d, ...c, city, amount: Number(c.amount) || 0 };
      const { error } = await (supabase.from("sale_contracts") as any).update({
        number: c.number || null, buyer_name: c.buyerName, amount: Number(c.amount) || 0, data: payload,
      }).eq("id", row.id);
      if (error) { setBusy(false); return toast.error(error.message); }
      const { buildSaleContractPdfBlob } = await import("@/lib/sale-contract-pdf");
      const blob = await buildSaleContractPdfBlob(payload);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `Договор купли-продажи ${c.number || ""} ${c.buyerName}.pdf`.replace(/\s+/g, " ").trim();
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setBusy(false);
      toast.success("Договор обновлён и скачан"); setOpen(false); onSaved();
    } catch (err: any) {
      setBusy(false);
      toast.error(err?.message ?? "Ошибка");
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="outline">Изменить</Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Изменить договор №{row.number ?? ""}</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="font-medium text-sm">Покупатель</div>
          <div className="grid grid-cols-2 gap-3">
            {F("№ договора", "number")}
            {F("ФИО покупателя", "buyerName")}
            {F("Паспорт (серия и номер)", "passportSeries")}
            {F("Дата выдачи", "passportIssuedDate", "date")}
          </div>
          {F("Кем выдан", "passportIssuedBy")}
          {F("Адрес регистрации", "registrationAddress")}
          <div className="grid grid-cols-2 gap-3">
            {F("Телефон", "phone")}
            {F("Эл. почта", "email")}
          </div>
          <div className="font-medium text-sm pt-2">Велосипед</div>
          <div className="grid grid-cols-2 gap-3">
            {F("Марка, модель", "model")}
            {F("Рама (номер / материал)", "frame")}
            {F("Мотор (мощность / производитель)", "motor")}
            {F("АКБ (тип, ёмкость, количество, номера)", "battery")}
            {F("Цвет", "color")}
            {F("Год выпуска", "year")}
            {F("Сумма", "amount", "number")}
          </div>
          {F("Комплектация", "equipment")}
          {F("Документы, передаваемые с товаром (для акта)", "documents")}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "..." : "Сохранить и перегенерировать PDF"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SaleContractsArchive({ locationIds, canDelete }: { locationIds: string[]; canDelete: boolean }) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const { data } = useQuery({
    queryKey: ["sale_contracts", locationIds.join(",")],
    queryFn: async () => {
      if (locationIds.length === 0) return [];
      const { data, error } = await (supabase.from("sale_contracts") as any)
        .select("*").in("location_id", locationIds).order("created_at", { ascending: false });
      if (error) throw error; return data ?? [];
    },
  });
  const download = async (r: any) => {
    try {
      const { buildSaleContractPdfBlob } = await import("@/lib/sale-contract-pdf");
      const { cityNameForLocation } = await import("@/lib/contract-templates");
      const city = r.data?.city || await cityNameForLocation(r.location_id);
      const blob = await buildSaleContractPdfBlob({ ...r.data, city });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `Договор купли-продажи ${r.number ?? ""} ${r.buyer_name}.pdf`.replace(/\s+/g, " ").trim();
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e: any) { toast.error(e?.message ?? "Ошибка"); }
  };
  const s = q.trim().toLowerCase();
  const rows = (data ?? []).filter((r: any) => !s || (r.buyer_name ?? "").toLowerCase().includes(s) || (r.number ?? "").toLowerCase().includes(s) || (r.data?.model ?? "").toLowerCase().includes(s));
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-xl font-semibold">Архив договоров купли-продажи</h2>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по ФИО, номеру, модели…" className="max-w-xs" />
      </div>
      <Card><CardContent className="p-0">
        <Table>
          <TableHeader><TableRow>
            <TableHead>№</TableHead><TableHead>Дата</TableHead><TableHead>Покупатель</TableHead>
            <TableHead>Велосипед</TableHead><TableHead>Сумма</TableHead><TableHead></TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {rows.map((r: any) => (
              <TableRow key={r.id}>
                <TableCell>{r.number ?? "—"}</TableCell>
                <TableCell>{new Date(r.created_at).toLocaleDateString("ru-RU")}</TableCell>
                <TableCell>{r.buyer_name}{r.data?.phone ? <div className="text-xs text-muted-foreground">{r.data.phone}</div> : null}</TableCell>
                <TableCell>{r.data?.model ?? "—"}</TableCell>
                <TableCell>{fmtMoney(r.amount)}</TableCell>
                <TableCell className="text-right whitespace-nowrap space-x-1">
                  <EditContractBtn row={r} onSaved={() => qc.invalidateQueries({ queryKey: ["sale_contracts"] })} />
                  <Button size="sm" variant="outline" onClick={() => download(r)}>Договор + акт</Button>
                  {canDelete && (
                    <Button size="icon" variant="ghost" onClick={async () => {
                      if (!confirm("Удалить договор из архива?")) return;
                      const { error } = await (supabase.from("sale_contracts") as any).delete().eq("id", r.id);
                      if (error) return toast.error(error.message);
                      qc.invalidateQueries({ queryKey: ["sale_contracts"] });
                    }}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-6">Договоров пока нет</TableCell></TableRow>}
          </TableBody>
        </Table>
      </CardContent></Card>
    </div>
  );
}
