import { createFileRoute } from "@tanstack/react-router";
import { matchesBikeSearch } from "@/lib/bike-search";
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
import { Plus, Trash2, Pencil, BarChart3, Wrench, History } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { fmtMoney, fmtDate, fmtDateTime, periodLabel } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/lib/auth";
import { useLocationCtx } from "@/lib/location-context";
import { ImageUpload } from "@/components/image-upload";

export const Route = createFileRoute("/bikes")({
  head: () => ({ meta: [
    { title: "Велосипеды — Veldos" },
    { name: "description", content: "Парк велосипедов Veldos: номера и доступность по пунктам выдачи." },
    { property: "og:title", content: "Велосипеды — Veldos" },
    { property: "og:description", content: "Парк велосипедов Veldos: номера и доступность по пунктам выдачи." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppShell><BikesPage /></AppShell>,
});

const STATUS_GROUPS: { key: string; label: string; color: string }[] = [
  { key: "available", label: "Готовы к сдаче", color: "border-green-500 bg-green-50 dark:bg-green-950/30" },
  { key: "rented", label: "В аренде", color: "border-blue-500 bg-blue-50 dark:bg-blue-950/30" },
  { key: "maintenance", label: "На ремонте", color: "border-orange-500 bg-orange-50 dark:bg-orange-950/30" },
  { key: "retired", label: "Списанные", color: "border-gray-400 bg-gray-50 dark:bg-gray-950/30" },
];

function BikesPage() {
  const qc = useQueryClient();
  const { isOwner, isManager } = useAuth();
  const canManageBikes = isOwner || isManager;
  const { locationId, locations, cityId } = useLocationCtx();
  const [open, setOpen] = useState(false);
  const [profitFor, setProfitFor] = useState<any | null>(null);
  const [repairsFor, setRepairsFor] = useState<any | null>(null);
  const [search, setSearch] = useState("");

  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const { data: bikes } = useQuery({
    queryKey: ["bikes", locationId ?? cityId, cityLocationIds.join(",")],
    queryFn: async () => {
      let q = (supabase.from("bikes") as any).select("*").is("deleted_at", null).order("model");
      if (locationId) q = q.eq("location_id", locationId);
      else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
      else return [];
      const { data, error } = await q;
      if (error) throw error; return data ?? [];
    },
  });

  const currentLocation = locations.find((l) => l.id === locationId);
  const noLocations = locations.length === 0;

  const remove = async (id: string) => {
    if (!confirm("Удалить велосипед? История аренд и ремонтов сохранится в отчётах.")) return;
    const { error } = await supabase.from("bikes").delete().eq("id", id);
    if (error) {
      // Has rental/repair history: hide instead of deleting so statistics remain
      const { error: e2 } = await (supabase.from("bikes") as any)
        .update({ deleted_at: new Date().toISOString(), status: "retired" })
        .eq("id", id);
      if (e2) return toast.error(e2.message);
    }
    qc.invalidateQueries({ queryKey: ["bikes"] });
    toast.success("Удалено");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Велосипеды</h1>
          <p className="text-muted-foreground mt-1">
            {currentLocation ? `Парк пункта «${currentLocation.name}»` : noLocations ? "Сначала добавьте пункт выдачи в разделе «Сотрудники»" : "Все пункты выбранного города"}
          </p>
        </div>
        {canManageBikes && !noLocations && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" /> Добавить</Button></DialogTrigger>
            <DialogContent className="max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Новый велосипед</DialogTitle></DialogHeader>
              <BikeForm defaultLocationId={locationId} onDone={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["bikes"] }); }} />
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="relative max-w-md">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск по названию или № велосипеда…" />
      </div>

      <div className="space-y-6">
        {STATUS_GROUPS.map((g) => {
          const items = (bikes ?? []).filter((b: any) => b.status === g.key).filter((b: any) => {
            return matchesBikeSearch(search, [b.serial_number], [b.model, b.frame_number, b.motor_number]);
          });
          if (items.length === 0 && g.key === "retired") return null;
          return (
            <Card key={g.key} className={`border-l-4 ${g.color}`}>
              <CardContent className="p-4">
                <h2 className="font-semibold mb-3">{g.label} <span className="text-muted-foreground font-normal">· {items.length}</span></h2>
                {items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Нет</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((b: any) => (
                      <div key={b.id} className="flex items-start gap-3 p-3 rounded-md bg-card border">
                        {b.image_url ? <img src={b.image_url} alt="" className="h-14 w-14 rounded object-cover flex-shrink-0" /> : <div className="h-14 w-14 rounded bg-muted flex-shrink-0" />}
                        <div className="flex-1 min-w-0">
                          <div className="font-medium truncate">{b.model}</div>
                          <div className="text-xs text-muted-foreground space-y-0.5 mt-0.5">
                            {b.serial_number && <div>№ {b.serial_number}</div>}
                            {b.frame_number && <div>Рама: {b.frame_number}</div>}
                            {b.motor_number && <div>Мотор: {b.motor_number}</div>}
                            {b.iot_module && <div>IoT: {b.iot_module}</div>}
                          </div>
                          {b.notes && <div className="text-xs mt-1 italic text-muted-foreground">{b.notes}</div>}
                          {b.status === "maintenance" && b.repair_note && (
                            <div className="text-xs mt-2 p-2 rounded bg-orange-100 dark:bg-orange-950/50 text-orange-900 dark:text-orange-100 flex gap-1">
                              <Wrench className="h-3 w-3 flex-shrink-0 mt-0.5" /><span>{b.repair_note}</span>
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col gap-1">
                          {isOwner && (
                            <Button size="icon" variant="ghost" onClick={() => setProfitFor(b)} title="Доход"><BarChart3 className="h-4 w-4" /></Button>
                          )}
                          {!isOwner && isManager && (
                            <Button size="icon" variant="ghost" onClick={() => setRepairsFor(b)} title="История ремонтов"><History className="h-4 w-4" /></Button>
                          )}
                          {canManageBikes && (
                            <EditBikeButton bike={b} onSaved={() => qc.invalidateQueries({ queryKey: ["bikes"] })} />
                          )}
                          {isOwner && (
                            <Button size="icon" variant="ghost" onClick={() => remove(b.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <ProfitDialog bike={profitFor} onClose={() => setProfitFor(null)} />
      <RepairHistoryDialog bike={repairsFor} onClose={() => setRepairsFor(null)} />
    </div>
  );
}

function RepairHistoryDialog({ bike, onClose }: { bike: any; onClose: () => void }) {
  const { data } = useQuery({
    queryKey: ["bike-repair-history", bike?.id],
    enabled: !!bike,
    queryFn: async () => {
      const { data: repairs } = await supabase
        .from("repairs")
        .select("id,repair_number,created_at,completed_at,description,master_note,status,master_id")
        .eq("bike_id", bike.id)
        .order("created_at", { ascending: false });
      const list = repairs ?? [];
      const masterIds = Array.from(new Set(list.map((r: any) => r.master_id).filter(Boolean)));
      const masterMap: Record<string, string> = {};
      if (masterIds.length) {
        const { data: profs } = await supabase.from("profiles").select("id,full_name").in("id", masterIds as string[]);
        (profs ?? []).forEach((p: any) => { masterMap[p.id] = p.full_name; });
      }
      return list.map((r: any) => ({ ...r, master_name: r.master_id ? masterMap[r.master_id] ?? "—" : "—" }));
    },
  });
  if (!bike) return null;
  const statusLabel: Record<string, string> = { in_progress: "В работе", completed: "Готово", paid_out: "Завершён" };
  return (
    <Dialog open={!!bike} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>История ремонтов: {bike.model}{bike.serial_number ? ` · №${bike.serial_number}` : ""}</DialogTitle>
        </DialogHeader>
        {!data?.length ? (
          <p className="text-sm text-muted-foreground">Ремонтов не было</p>
        ) : (
          <div className="border rounded overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>№</TableHead>
                  <TableHead>Принят</TableHead>
                  <TableHead>Завершён</TableHead>
                  <TableHead>Что сделать</TableHead>
                  <TableHead>Что сделано</TableHead>
                  <TableHead>Мастер</TableHead>
                  <TableHead>Статус</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((r: any) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">{r.repair_number ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{fmtDate(r.created_at)}</TableCell>
                    <TableCell className="whitespace-nowrap">{r.completed_at ? fmtDate(r.completed_at) : "—"}</TableCell>
                    <TableCell className="max-w-[240px] whitespace-pre-wrap">{r.description}</TableCell>
                    <TableCell className="max-w-[240px] whitespace-pre-wrap">{r.master_note || "—"}</TableCell>
                    <TableCell>{r.master_name}</TableCell>
                    <TableCell><Badge variant="outline">{statusLabel[r.status] ?? r.status}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ProfitDialog({ bike, onClose }: { bike: any; onClose: () => void }) {
  const { data } = useQuery({
    queryKey: ["bike-history", bike?.id],
    enabled: !!bike,
    queryFn: async () => {
      const [rentalsRes, repairsRes] = await Promise.all([
        supabase
          .from("rentals")
          .select("id,start_date,end_date,returned_at,period,amount_paid,deposit,damage_charge,status,archived,payment_source,customer:customers(id,full_name,phone)")
          .eq("bike_id", bike.id)
          .order("start_date", { ascending: false }),
        supabase
          .from("repairs")
          .select("id,created_at,completed_at,description,status,parts_cost,labor_cost,master_id,repair_parts(qty,unit_cost)")
          .eq("bike_id", bike.id)
          .order("created_at", { ascending: false }),
      ]);
      const rentals = rentalsRes.data ?? [];
      const repairs = repairsRes.data ?? [];
      const masterIds = Array.from(new Set(repairs.map((r: any) => r.master_id).filter(Boolean)));
      let masterMap: Record<string, string> = {};
      if (masterIds.length) {
        const { data: profs } = await supabase.from("profiles").select("id,full_name").in("id", masterIds);
        (profs ?? []).forEach((p: any) => { masterMap[p.id] = p.full_name; });
      }
      // Для своего парка запчасти считаются по закупочной цене, а не по цене продажи.
      const repairsWithMaster = repairs.map((r: any) => {
        const parts = (r.repair_parts ?? []) as any[];
        const partsPurchase = parts.length
          ? parts.reduce((s: number, p: any) => s + Number(p.qty || 0) * Number(p.unit_cost || 0), 0)
          : Number(r.parts_cost || 0);
        return { ...r, parts_cost: partsPurchase, master_name: r.master_id ? masterMap[r.master_id] ?? "—" : "—" };
      });
      const rentalsTotal = rentals.reduce((s: number, r: any) => s + Number(r.amount_paid || 0) + Number(r.damage_charge || 0), 0);
      const repairsTotal = repairsWithMaster
        .filter((r: any) => r.status === "completed" || r.status === "paid_out")
        .reduce((s: number, r: any) => s + Number(r.parts_cost || 0) + Number(r.labor_cost || 0), 0);
      const partsOnly = repairsWithMaster
        .filter((r: any) => r.status === "completed" || r.status === "paid_out")
        .reduce((s: number, r: any) => s + Number(r.parts_cost || 0), 0);
      const profit = rentalsTotal - partsOnly;
      const firstRental = rentals[rentals.length - 1];
      const startedAt = firstRental?.start_date ?? null;
      const uniqueCustomers = new Set(rentals.map((r: any) => r.customer?.id).filter(Boolean)).size;
      return { rentals, repairs: repairsWithMaster, rentalsTotal, repairsTotal, partsOnly, profit, startedAt, uniqueCustomers };
    },
  });
  if (!bike) return null;
  const estimated = Number(bike.estimated_value || 0);
  const amortPct = estimated > 0 ? Math.round((Number(data?.profit ?? 0) / estimated) * 100) : null;
  const repairStatusLabel: Record<string, string> = {
    in_progress: "В работе", completed: "Готово", paid_out: "Выплачено",
  };
  const rentalStatusLabel: Record<string, string> = {
    active: "Активна", returned: "Возвращён",
  };
  return (
    <Dialog open={!!bike} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>История велосипеда: {bike.model}{bike.serial_number ? ` · №${bike.serial_number}` : ""}</DialogTitle>
        </DialogHeader>
        <div className="space-y-5 text-sm">
          {/* Общие параметры */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Info label="В систему" value={fmtDate(bike.created_at)} />
            <Info label="Первая аренда" value={data?.startedAt ? fmtDate(data.startedAt) : "—"} />
            <Info label="Уникальных клиентов" value={data?.uniqueCustomers ?? 0} />
            <Info label="Всего аренд" value={data?.rentals?.length ?? 0} />
            <Info label="Оценочная стоимость" value={fmtMoney(estimated)} />
            <Info label="Доход с аренд" value={fmtMoney(data?.rentalsTotal ?? 0)} />
            <Info label="Расходы (запчасти)" value={<span className="text-destructive">{fmtMoney(data?.partsOnly ?? 0)}</span>} />
            <Info
              label="Чистая прибыль"
              value={<span className={Number(data?.profit ?? 0) >= 0 ? "text-green-600 font-semibold" : "text-destructive font-semibold"}>{fmtMoney(data?.profit ?? 0)}</span>}
            />
            <Info
              label="Окупаемость / амортизация"
              value={amortPct === null ? "—" : <span className={amortPct >= 100 ? "text-green-600 font-semibold" : ""}>{amortPct}% от стоимости</span>}
            />
            <Info label="Ремонтов всего" value={data?.repairs?.length ?? 0} />
            <Info label="Затраты на ремонты (вкл. работу)" value={fmtMoney(data?.repairsTotal ?? 0)} />
            <Info label="Текущий статус" value={bike.status} />
          </div>

          {/* Аренды */}
          <div>
            <h3 className="font-semibold mb-2">Аренды ({data?.rentals?.length ?? 0})</h3>
            {!data?.rentals?.length ? (
              <p className="text-muted-foreground">Аренд не было</p>
            ) : (
              <div className="border rounded overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Дата</TableHead>
                      <TableHead>Клиент</TableHead>
                      <TableHead>Период</TableHead>
                      <TableHead>Возвращён</TableHead>
                      <TableHead className="text-right">Оплата</TableHead>
                      <TableHead className="text-right">Залог</TableHead>
                      <TableHead className="text-right">Ущерб</TableHead>
                      <TableHead>Статус</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.rentals.map((r: any) => (
                      <TableRow key={r.id}>
                        <TableCell>{fmtDate(r.start_date)}</TableCell>
                        <TableCell>{r.customer?.full_name ?? "—"}</TableCell>
                        <TableCell>{periodLabel(r.period)}</TableCell>
                        <TableCell>{r.returned_at ? fmtDate(r.returned_at) : "—"}</TableCell>
                        <TableCell className="text-right">{fmtMoney(r.amount_paid)}</TableCell>
                        <TableCell className="text-right">{fmtMoney(r.deposit)}</TableCell>
                        <TableCell className="text-right">{Number(r.damage_charge) ? fmtMoney(r.damage_charge) : "—"}</TableCell>
                        <TableCell><Badge variant={r.status === "returned" ? "secondary" : "default"}>{rentalStatusLabel[r.status] ?? r.status}</Badge></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          {/* Ремонты */}
          <div>
            <h3 className="font-semibold mb-2">Ремонты ({data?.repairs?.length ?? 0})</h3>
            {!data?.repairs?.length ? (
              <p className="text-muted-foreground">Ремонтов не было</p>
            ) : (
              <div className="border rounded overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Дата</TableHead>
                      <TableHead>Описание</TableHead>
                      <TableHead>Мастер</TableHead>
                      <TableHead className="text-right">Запчасти</TableHead>
                      <TableHead className="text-right">Работа</TableHead>
                      <TableHead className="text-right">Итого</TableHead>
                      <TableHead>Статус</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.repairs.map((r: any) => (
                      <TableRow key={r.id}>
                        <TableCell>{fmtDate(r.created_at)}</TableCell>
                        <TableCell className="max-w-[260px] truncate" title={r.description}>{r.description}</TableCell>
                        <TableCell>{r.master_name ?? "—"}</TableCell>
                        <TableCell className="text-right">{fmtMoney(r.parts_cost)}</TableCell>
                        <TableCell className="text-right">{fmtMoney(r.labor_cost)}</TableCell>
                        <TableCell className="text-right font-medium">{fmtMoney(Number(r.parts_cost || 0) + Number(r.labor_cost || 0))}</TableCell>
                        <TableCell><Badge variant="outline">{repairStatusLabel[r.status] ?? r.status}</Badge></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Info({ label, value }: { label: string; value: any }) {
  return (
    <div className="rounded border p-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium mt-0.5">{value}</div>
    </div>
  );
}

function BikeForm({ bike, defaultLocationId, onDone }: { bike?: any; defaultLocationId?: string | null; onDone: () => void }) {
  const { locations, cities } = useLocationCtx();
  const [model, setModel] = useState(bike?.model ?? "");
  const [serial, setSerial] = useState(bike?.serial_number ?? "");
  const [frame, setFrame] = useState(bike?.frame_number ?? "");
  const [motor, setMotor] = useState(bike?.motor_number ?? "");
  const [iot, setIot] = useState(bike?.iot_module ?? "");
  const [repairNote, setRepairNote] = useState(bike?.repair_note ?? "");
  const [bikeNotes, setBikeNotes] = useState(bike?.notes ?? "");
  const [status, setStatus] = useState(bike?.status ?? "available");
  const [pw1, setPw1] = useState(String(bike?.price_week_1 ?? ""));
  const [pw2, setPw2] = useState(String(bike?.price_week_2 ?? ""));
  const [pm1, setPm1] = useState(String(bike?.price_month_1 ?? ""));
  const [color, setColor] = useState(bike?.color ?? "");
  const [estValue, setEstValue] = useState(String(bike?.estimated_value ?? ""));
  
  const [imageUrl, setImageUrl] = useState<string | null>(bike?.image_url ?? null);
  const [locId, setLocId] = useState<string | null>(bike?.location_id ?? defaultLocationId ?? null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locId) return toast.error("Выберите пункт выдачи");
    setBusy(true);
    const payload: any = {
      model, serial_number: serial || null, image_url: imageUrl, status,
      frame_number: frame || null, motor_number: motor || null,
      iot_module: iot || null, repair_note: repairNote || null, notes: bikeNotes || null,
      price_week_1: Number(pw1) || 0, price_week_2: Number(pw2) || 0, price_month_1: Number(pm1) || 0,
      color: color || null,
      estimated_value: Number(estValue) || 0,
      battery_count: bike?.battery_count ?? 0,
      location_id: locId,
    };
    const { error } = bike
      ? await supabase.from("bikes").update(payload).eq("id", bike.id)
      : await supabase.from("bikes").insert(payload);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Сохранено"); onDone();
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-2"><Label>Фото</Label><ImageUpload value={imageUrl} onChange={setImageUrl} folder="bikes" /></div>
      <div className="space-y-2"><Label>Модель</Label><Input value={model} onChange={(e) => setModel(e.target.value)} required /></div>
      <div className="space-y-2">
        <Label>Пункт выдачи</Label>
        <Select value={locId ?? ""} onValueChange={(v) => setLocId(v)}>
          <SelectTrigger><SelectValue placeholder="Выберите пункт" /></SelectTrigger>
          <SelectContent>
            {locations.map((l) => {
              const city = cities.find((c) => c.id === l.city_id);
              return <SelectItem key={l.id} value={l.id}>{city?.name} · {l.name}</SelectItem>;
            })}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>№ велосипеда</Label><Input value={serial} onChange={(e) => setSerial(e.target.value)} /></div>
        <div className="space-y-2"><Label>№ рамы</Label><Input value={frame} onChange={(e) => setFrame(e.target.value)} /></div>
        <div className="space-y-2"><Label>№ мотор-колеса</Label><Input value={motor} onChange={(e) => setMotor(e.target.value)} /></div>
        <div className="space-y-2">
          <Label>Starline / IoT модуль</Label>
          <Input value={iot} onChange={(e) => setIot(e.target.value)} placeholder="IMEI 869727075673671 · SIM 79991234567" />
          <p className="text-xs text-muted-foreground">15 цифр IMEI из StarLine и номер SIM — по ним находите трекер в приложении.</p>
        </div>
      </div>
      <div className="space-y-2">
        <Label>Статус</Label>
        <Select value={status} onValueChange={(v) => setStatus(v as any)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="available">Готов к сдаче</SelectItem>
            <SelectItem value="rented">В аренде</SelectItem>
            <SelectItem value="maintenance">На ремонте</SelectItem>
            <SelectItem value="retired">Списан</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2"><Label>Заметки</Label><Textarea value={bikeNotes} onChange={(e) => setBikeNotes(e.target.value)} rows={2} placeholder="Особенности, комплектация…" /></div>
      {status === "maintenance" && (
        <div className="space-y-2"><Label>Описание требуемого ремонта (видит мастер)</Label><Textarea value={repairNote} onChange={(e) => setRepairNote(e.target.value)} rows={2} /></div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Цвет</Label><Input value={color} onChange={(e) => setColor(e.target.value)} /></div>
        <div className="space-y-2"><Label>Оценочная стоимость, ₽</Label><Input type="number" value={estValue} onChange={(e) => setEstValue(e.target.value)} /></div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-2"><Label>1 нед., ₽</Label><Input type="number" value={pw1} onChange={(e) => setPw1(e.target.value)} /></div>
        <div className="space-y-2"><Label>2 нед., ₽</Label><Input type="number" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
        <div className="space-y-2"><Label>1 мес., ₽</Label><Input type="number" value={pm1} onChange={(e) => setPm1(e.target.value)} /></div>
      </div>
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "..." : "Сохранить"}</Button>
    </form>
  );
}

function EditBikeButton({ bike, onSaved }: { bike: any; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="icon" variant="ghost"><Pencil className="h-4 w-4" /></Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Редактировать велосипед</DialogTitle></DialogHeader>
        <BikeForm bike={bike} onDone={() => { setOpen(false); onSaved(); }} />
      </DialogContent>
    </Dialog>
  );
}
