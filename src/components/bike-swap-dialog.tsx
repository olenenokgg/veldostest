import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/lib/auth";
import { bikeSwapDocName, bikeSwapOverrides, swapCandidates } from "@/lib/bike-swap";
import { rentalBikeFields } from "@/lib/rental-bike";
import { rentalBikeOptions } from "@/lib/rental-bike-options";
import { parseRentalPrice, rentalPrice } from "@/lib/rental-price";
import type { DocItem } from "@/components/docs-upload";

type Swapped = { fromBikeId: string; toBikeId: string; at: Date };

const BIKE_COLUMNS = "id,model,serial_number,frame_number,motor_number,color,estimated_value,battery_count";

export function BikeSwapDialog({ rental, onClose, onDone }: { rental: any; onClose: () => void; onDone: () => void }) {
  const { user } = useAuth();
  const locationId: string | null = rental.bike?.location_id ?? null;
  const [newBikeId, setNewBikeId] = useState("");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  // Once the replacement is saved, only the appendix may be retried — never the replacement itself.
  const [swapped, setSwapped] = useState<Swapped | null>(null);

  const options = useQuery(rentalBikeOptions(user?.id, locationId ? [locationId] : [], true));
  const candidates = swapCandidates(options.data ?? [], rental.bike_id, locationId);

  const attachAppendix = async (swap: Swapped) => {
    const batteryIds: string[] = Array.isArray(rental.battery_ids) ? rental.battery_ids : [];
    const [fresh, customer, newBike, batteries, extensions] = await Promise.all([
      supabase.from("rentals").select("documents,document_overrides,contract_number,start_date,end_date,amount_paid,deposit").eq("id", rental.id).single(),
      rental.customer_id ? supabase.from("customers").select("*").eq("id", rental.customer_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      supabase.from("bikes").select(BIKE_COLUMNS).eq("id", swap.toBikeId).single(),
      batteryIds.length > 0 ? supabase.from("batteries").select("number").in("id", batteryIds) : Promise.resolve({ data: [], error: null }),
      supabase.from("rental_extensions").select("amount").eq("rental_id", rental.id),
    ]);
    for (const res of [fresh, customer, newBike, batteries, extensions]) if (res.error) throw res.error;
    if (!fresh.data || !newBike.data) throw new Error("Не удалось прочитать данные аренды");

    const [{ buildBikeSwapPdfBlob }, templates] = await Promise.all([import("@/lib/contract-pdf"), import("@/lib/contract-templates")]);
    const [template, city] = await Promise.all([templates.overridesForLocation(locationId), templates.cityNameForLocation(locationId)]);
    const saved = (fresh.data.document_overrides ?? {}) as Record<string, any>;
    const newPrice = price.trim() ? parseRentalPrice(price) : undefined;
    const start = new Date(fresh.data.start_date);
    const end = new Date(fresh.data.end_date);
    const extensionTotal = (extensions.data ?? []).reduce((sum: number, e: any) => sum + Number(e.amount), 0);
    const overrides = bikeSwapOverrides(template, saved);
    const batteryNumbers = (batteries.data ?? []).map((b: any) => String(b.number));
    const c: Record<string, any> = customer.data ?? {};
    const blob = await buildBikeSwapPdfBlob(
      {
        contractNumber: fresh.data.contract_number || "—",
        date: start,
        city,
        customer: {
          full_name: c["full_name"] ?? rental.customer?.full_name ?? "",
          phone: c["phone"] ?? null,
          birth_date: c["birth_date"] ?? null,
          passport_type: c["passport_type"] ?? null,
          passport_series_number: c["passport_series_number"] ?? null,
          passport_issued_by: c["passport_issued_by"] ?? null,
          passport_issued_date: c["passport_issued_date"] ?? null,
          registration_address: c["registration_address"] ?? null,
          actual_address: c["actual_address"] ?? null,
          additional_phone: c["additional_phone"] ?? null,
          additional_phone_owner: c["additional_phone_owner"] ?? null,
        },
        // Аккумуляторы остаются прежними: их число берётся из аренды, а не из карточки нового велосипеда.
        bike: {
          ...rentalBikeFields(newBike.data),
          battery_count: typeof saved["bikeBatteryCount"] === "number" ? saved["bikeBatteryCount"] : newBike.data.battery_count ?? 0,
          battery_numbers: batteryNumbers,
        },
        periodDays: Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400_000)),
        startDate: start,
        endDate: end,
        amount: newPrice ?? rentalPrice(fresh.data, extensionTotal),
        deposit: Number(fresh.data.deposit) || 0,
      },
      swap.at,
      overrides,
    );

    const doc: DocItem = { name: bikeSwapDocName(fresh.data.contract_number, swap.at), path: `rentals/${rental.id}/bike-swap-${swap.at.getTime()}.pdf` };
    const upload = await supabase.storage.from("rental-docs").upload(doc.path, blob, { contentType: "application/pdf", upsert: true });
    if (upload.error) throw upload.error;
    const docs = (Array.isArray(fresh.data.documents) ? fresh.data.documents : []) as unknown as DocItem[];
    const update: Record<string, unknown> = { documents: [...docs.filter((d) => d.path !== doc.path), doc] };
    if (newPrice !== undefined) update["document_overrides"] = { ...saved, rentalPrice: newPrice };
    const { error } = await supabase.from("rentals").update(update as any).eq("id", rental.id);
    if (error) throw error;
  };

  const submit = async () => {
    setBusy(true);
    let swap = swapped;
    try {
      if (price.trim()) parseRentalPrice(price);
      if (!swap) {
        if (!newBikeId) throw new Error("Выберите велосипед для замены");
        const { error } = await supabase.rpc("swap_rental_bike", { _rental_id: rental.id, _new_bike_id: newBikeId });
        if (error) throw error;
        swap = { fromBikeId: rental.bike_id, toBikeId: newBikeId, at: new Date() };
        setSwapped(swap);
      }
      await attachAppendix(swap);
      toast.success("Велосипед заменён, Приложение №3 добавлено в документы аренды");
      onDone();
    } catch (e: any) {
      const message = e?.message ?? "Ошибка";
      toast.error(swap ? `Велосипед заменён, но Приложение №3 не сформировано: ${message}` : message);
      if (!swap) void options.refetch();
    } finally {
      setBusy(false);
    }
  };

  const close = () => (swapped ? onDone() : onClose());

  return (
    <Dialog open onOpenChange={(v) => !v && !busy && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Замена велосипеда</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <div>
            Договор №{rental.contract_number ?? "—"} · {rental.customer?.full_name ?? ""}<br />
            Сейчас выдан: {rental.bike?.model} №{rental.bike?.serial_number ?? "—"}
          </div>
          {swapped ? (
            <p className="text-destructive">Велосипед уже заменён. Осталось сформировать Приложение №3 — нажмите кнопку ещё раз.</p>
          ) : (
            <>
              <div>
                <Label htmlFor="swap-bike">Новый велосипед</Label>
                {options.isError ? (
                  <div className="flex items-center gap-2">
                    <span className="text-destructive">Не удалось загрузить велосипеды.</span>
                    <Button type="button" size="sm" variant="outline" onClick={() => void options.refetch()}>Повторить</Button>
                  </div>
                ) : (
                  <Select value={newBikeId} onValueChange={setNewBikeId}>
                    <SelectTrigger id="swap-bike">
                      <SelectValue placeholder={options.isLoading ? "Загрузка…" : candidates.length === 0 ? "Свободных велосипедов нет" : "Выберите велосипед"} />
                    </SelectTrigger>
                    <SelectContent>
                      {candidates.map((b) => (
                        <SelectItem key={b.id} value={b.id}>{b.model} · №{b.serial_number ?? "—"}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <div>
                <Label htmlFor="swap-price">Новая стоимость аренды, ₽</Label>
                <Input id="swap-price" type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Не меняется" />
              </div>
              <p className="text-xs text-muted-foreground">Договор и акт не переформировываются: к документам аренды добавится Приложение №3 — текст договора с данными нового велосипеда.</p>
            </>
          )}
          <Button className="w-full" disabled={busy || (!swapped && !newBikeId)} onClick={() => void submit()}>
            {busy ? "Сохранение…" : swapped ? "Сформировать Приложение №3" : "Заменить и сформировать Приложение №3"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
