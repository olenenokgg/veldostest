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
import { Plus, Trash2, Pencil, BarChart3, Wrench } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { fmtMoney } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { useLocationCtx } from "@/lib/location-context";
import { ImageUpload } from "@/components/image-upload";

export const Route = createFileRoute("/bikes")({ component: () => <AppShell><BikesPage /></AppShell> });

const STATUS_GROUPS: { key: string; label: string; color: string }[] = [
  { key: "available", label: "Готовы к сдаче", color: "border-green-500 bg-green-50 dark:bg-green-950/30" },
  { key: "rented", label: "В аренде", color: "border-blue-500 bg-blue-50 dark:bg-blue-950/30" },
  { key: "maintenance", label: "На ремонте", color: "border-orange-500 bg-orange-50 dark:bg-orange-950/30" },
  { key: "retired", label: "Списанные", color: "border-gray-400 bg-gray-50 dark:bg-gray-950/30" },
];

function BikesPage() {
  const qc = useQueryClient();
  const { isOwner } = useAuth();
  const { locationId, locations, cityId } = useLocationCtx();
  const [open, setOpen] = useState(false);
  const [profitFor, setProfitFor] = useState<any | null>(null);

  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const { data: bikes } = useQuery({
    queryKey: ["bikes", locationId ?? cityId, cityLocationIds.join(",")],
    queryFn: async () => {
      let q = (supabase.from("bikes") as any).select("*").order("model");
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
    if (!confirm("Удалить велосипед?")) return;
    const { error } = await supabase.from("bikes").delete().eq("id", id);
    if (error) return toast.error(error.message);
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
        {isOwner && !noLocations && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" /> Добавить</Button></DialogTrigger>
            <DialogContent className="max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Новый велосипед</DialogTitle></DialogHeader>
              <BikeForm defaultLocationId={locationId} onDone={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["bikes"] }); }} />
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="space-y-6">
        {STATUS_GROUPS.map((g) => {
          const items = (bikes ?? []).filter((b: any) => b.status === g.key);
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
                          {b.status === "maintenance" && b.repair_note && (
                            <div className="text-xs mt-2 p-2 rounded bg-orange-100 dark:bg-orange-950/50 text-orange-900 dark:text-orange-100 flex gap-1">
                              <Wrench className="h-3 w-3 flex-shrink-0 mt-0.5" /><span>{b.repair_note}</span>
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col gap-1">
                          <Button size="icon" variant="ghost" onClick={() => setProfitFor(b)} title="Доход"><BarChart3 className="h-4 w-4" /></Button>
                          {isOwner && (
                            <>
                              <EditBikeButton bike={b} onSaved={() => qc.invalidateQueries({ queryKey: ["bikes"] })} />
                              <Button size="icon" variant="ghost" onClick={() => remove(b.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                            </>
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
    </div>
  );
}

function ProfitDialog({ bike, onClose }: { bike: any; onClose: () => void }) {
  const { data } = useQuery({
    queryKey: ["bike-profit", bike?.id],
    enabled: !!bike,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("bike_profit", { _bike_id: bike.id });
      if (error) throw error;
      return data?.[0] ?? { rentals_total: 0, repairs_total: 0, profit: 0 };
    },
  });
  if (!bike) return null;
  return (
    <Dialog open={!!bike} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Отчёт: {bike.model}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="flex justify-between"><span>Доход с аренд:</span><b>{fmtMoney(data?.rentals_total)}</b></div>
          <div className="flex justify-between"><span>Расходы на ремонты:</span><b className="text-destructive">{fmtMoney(data?.repairs_total)}</b></div>
          <div className="flex justify-between border-t pt-3"><span className="font-semibold">Чистая прибыль:</span><b className={Number(data?.profit) >= 0 ? "text-green-600" : "text-destructive"}>{fmtMoney(data?.profit)}</b></div>
        </div>
      </DialogContent>
    </Dialog>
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
  const [status, setStatus] = useState(bike?.status ?? "available");
  const [pw1, setPw1] = useState(String(bike?.price_week_1 ?? ""));
  const [pw2, setPw2] = useState(String(bike?.price_week_2 ?? ""));
  const [pm1, setPm1] = useState(String(bike?.price_month_1 ?? ""));
  const [color, setColor] = useState(bike?.color ?? "");
  const [estValue, setEstValue] = useState(String(bike?.estimated_value ?? ""));
  const [batteryCount, setBatteryCount] = useState(String(bike?.battery_count ?? ""));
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
      iot_module: iot || null, repair_note: repairNote || null,
      price_week_1: Number(pw1) || 0, price_week_2: Number(pw2) || 0, price_month_1: Number(pm1) || 0,
      color: color || null,
      estimated_value: Number(estValue) || 0,
      battery_count: Number(batteryCount) || 0,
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
        <div className="space-y-2"><Label>Starline / IoT модуль</Label><Input value={iot} onChange={(e) => setIot(e.target.value)} /></div>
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
      {status === "maintenance" && (
        <div className="space-y-2"><Label>Описание требуемого ремонта (видит мастер)</Label><Textarea value={repairNote} onChange={(e) => setRepairNote(e.target.value)} rows={2} /></div>
      )}
      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-2"><Label>Цвет</Label><Input value={color} onChange={(e) => setColor(e.target.value)} /></div>
        <div className="space-y-2"><Label>Оценочная стоимость, ₽</Label><Input type="number" value={estValue} onChange={(e) => setEstValue(e.target.value)} /></div>
        <div className="space-y-2"><Label>Кол-во АКБ</Label><Input type="number" min="0" value={batteryCount} onChange={(e) => setBatteryCount(e.target.value)} /></div>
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
