import { PaymentPicker } from "@/components/payment-picker";
import { MIXED_PAYMENT, paymentFields, returnPaymentFields, paymentLabelOf, splitError, type PaymentSplit } from "@/lib/finance";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtMoney, fmtDateTime } from "@/lib/format";
import { cityNameForLocation } from "@/lib/contract-templates";
import { toast } from "sonner";

const PAYMENT_SOURCES = [
  { value: "cash", label: "Наличные" },
  { value: "yandex_pro", label: "Яндекс Про" },
  { value: "bank_transfer", label: "Безналичная оплата" },
  { value: "card", label: "Карта" },
  { value: "qr", label: "Qr" },
];

export function QuickExtendDialog({ rental, onClose, onDone }: { rental: any; onClose: () => void; onDone: () => void }) {
  const [days, setDays] = useState("7");
  const [extra, setExtra] = useState("0");
  const [note, setNote] = useState("");
  const [payment, setPayment] = useState<string>("cash");
  const [splits, setSplits] = useState<PaymentSplit[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (rental) {
      setDays("7"); setExtra("0"); setNote("");
      setPayment(rental.payment_source && rental.payment_source !== MIXED_PAYMENT ? rental.payment_source : "cash"); setSplits([]);
    }
  }, [rental]);
  if (!rental) return null;

  const submit = async () => {
    const splitErr = splitError(payment, splits, Number(extra) || 0);
    if (splitErr) return toast.error(splitErr);
    setBusy(true);
    const newEnd = new Date(new Date(rental.end_date).getTime() + (Number(days) || 0) * 86400_000).toISOString();
    const paymentLabel = payment === MIXED_PAYMENT ? paymentLabelOf(payment, splits) : (PAYMENT_SOURCES.find((p) => p.value === payment)?.label ?? payment);
    let mergedNotes = rental.notes ?? "";
    if (note.trim() || payment) {
      const stamp = new Date().toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
      const parts = [`+${Number(days) || 0} дн.`, `оплата: ${paymentLabel}`];
      if (note.trim()) parts.push(note.trim());
      const line = `[Продление ${stamp}, ${parts.join(", ")}]`;
      mergedNotes = mergedNotes ? `${mergedNotes}\n${line}` : line;
    }
    const { error } = await supabase.from("rentals").update({
      end_date: newEnd,
      amount_paid: Number(rental.amount_paid || 0) + (Number(extra) || 0),
      notes: mergedNotes || null,
    }).eq("id", rental.id);
    if (!error) {
      await (supabase.from("rental_extensions") as any).insert({
        rental_id: rental.id, location_id: rental.bike?.location_id ?? null,
        days: Number(days) || 0, amount: Number(extra) || 0, ...paymentFields(payment, splits),
      });
    }
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(`Продлено на ${days} дн.`);
    onDone();
  };

  return (
    <Dialog open={!!rental} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Продление аренды</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="text-sm text-muted-foreground">Текущий возврат до: {fmtDateTime(rental.end_date)}</div>
          <div className="space-y-2"><Label>Количество дней</Label><Input type="number" min="1" value={days} onChange={(e) => setDays(e.target.value)} /></div>
          <div className="space-y-2"><Label>Доплата, ₽</Label><Input type="number" step="0.01" value={extra} onChange={(e) => setExtra(e.target.value)} /></div>
          <div className="space-y-2">
            <Label>Способ оплаты</Label>
            <PaymentPicker value={payment} splits={splits} total={Number(extra) || 0}
              onChange={(v, sp) => { setPayment(v); setSplits(sp); }} />
          </div>
          <div className="space-y-2"><Label>Заметка к продлению</Label><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Например: бесплатный день, причина продления…" /></div>
          <Button onClick={submit} disabled={busy} className="w-full">{busy ? "..." : "Продлить"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function QuickReturnDialog({ rental, onClose, onDone }: { rental: any; onClose: () => void; onDone: () => void }) {
  const [depositReturned, setDepositReturned] = useState("");
  const [damage, setDamage] = useState("0");
  const [damagePayment, setDamagePayment] = useState<string>("cash");
  const [damageSplits, setDamageSplits] = useState<PaymentSplit[]>([]);
  const [otherCharge, setOtherCharge] = useState("0");
  const [sendToRepair, setSendToRepair] = useState(false);
  const [repairNote, setRepairNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (rental) { setDepositReturned(String(rental.deposit ?? 0)); setDamage("0"); setDamagePayment("cash"); setDamageSplits([]); setOtherCharge("0"); setSendToRepair(false); setRepairNote(""); }
  }, [rental]);
  if (!rental) return null;


  const submit = async () => {
    const paymentError = splitError(damagePayment, damageSplits, (Number(damage) || 0) + (Number(otherCharge) || 0));
    if ((Number(damage) || 0) + (Number(otherCharge) || 0) > 0 && paymentError) return toast.error(paymentError);
    setBusy(true);
    const returnedAt = new Date();
    const depositRetNum = Number(depositReturned) || 0;
    const damageNum = Number(damage) || 0;
    const otherNum = Number(otherCharge) || 0;
    try {
      const { data: full } = await supabase
        .from("rentals")
        .select("*, bike:bikes(*), customer:customers(*)")
        .eq("id", rental.id).maybeSingle();
      if (full) {
        const battIds: string[] = Array.isArray((full as any).battery_ids) ? (full as any).battery_ids : [];
        let battNumbers: string[] = [];
        if (battIds.length) {
          const { data: batts } = await supabase.from("batteries").select("id,number").in("id", battIds);
          battNumbers = (batts ?? []).map((b: any) => b.number).filter(Boolean);
        }
        const ov = ((full as any).document_overrides ?? {}) as any;
        const city = await cityNameForLocation((full as any).bike?.location_id);
        const { buildReturnActPdfBlob } = await import("@/lib/contract-pdf");
        const startDate = (full as any).start_date ? new Date((full as any).start_date) : new Date((full as any).created_at);
        const endDate = (full as any).end_date ? new Date((full as any).end_date) : returnedAt;
        const periodDays = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / 86400_000));
        const contractData = {
          contractNumber: (full as any).contract_number || "—",
          date: startDate,
          city,
          customer: {
            full_name: full.customer?.full_name || "—",
            birth_date: full.customer?.birth_date ?? null,
            passport_type: full.customer?.passport_type ?? "Паспорт РФ",
            passport_series_number: full.customer?.passport_series_number ?? null,
            passport_issued_by: full.customer?.passport_issued_by ?? null,
            passport_issued_date: full.customer?.passport_issued_date ?? null,
            registration_address: full.customer?.registration_address ?? null,
            actual_address: full.customer?.actual_address ?? null,
            phone: full.customer?.phone ?? null,
            additional_phone: full.customer?.additional_phone ?? null,
            additional_phone_owner: (full.customer as any)?.additional_phone_owner ?? null,
          },
          bike: {
            model: full.bike?.model || "—",
            serial_number: full.bike?.serial_number ?? null,
            frame_number: full.bike?.frame_number ?? null,
            motor_number: full.bike?.motor_number ?? null,
            color: full.bike?.color ?? null,
            estimated_value: full.bike?.estimated_value ?? null,
            battery_count: ov.bikeBatteryCount ?? battNumbers.length ?? 0,
            battery_type: ov.bikeBatteryType ?? "60V21Ah",
            battery_numbers: ov.bikeBatteryNumbers ?? battNumbers,
          },
          periodDays, startDate, endDate,
          amount: Number((full as any).amount_paid ?? 0),
          deposit: Number((full as any).deposit ?? 0),
        };
        const actBlob = await buildReturnActPdfBlob(contractData, {
          returnDate: returnedAt,
          depositReturned: depositRetNum,
          damageCharge: damageNum,
          otherCharge: otherNum,
          notes: (full as any).notes ?? null,
        }, ov);
        const stamp = Date.now();
        const safeNumber = String(contractData.contractNumber).replace(/[^a-zA-Zа-яА-Я0-9_-]/g, "_");
        const actPath = `rentals/${rental.id}/return-act-${stamp}.pdf`;
        const up = await supabase.storage.from("rental-docs").upload(actPath, actBlob, { contentType: "application/pdf", upsert: true });
        if (!up.error) {
          const docs = Array.isArray((full as any).documents) ? (full as any).documents : [];
          const filtered = docs.filter((d: any) => !/\/return-act-\d+\.pdf$/.test(d.path));
          const nextDocs = [...filtered, { name: `Акт_возврата_${safeNumber}.pdf`, path: actPath }];
          await supabase.from("rentals").update({ documents: nextDocs as any }).eq("id", rental.id);
        }
      }
    } catch (err) {
      console.error("return act pdf failed", err);
    }
    const { error } = await supabase.from("rentals").update({
      status: "returned",
      returned_at: returnedAt.toISOString(),
      archived: true,
      deposit_returned: depositRetNum,
      damage_charge: damageNum,
      ...returnPaymentFields(damagePayment, damageSplits, damageNum + otherNum),
      other_charge: otherNum,
    }).eq("id", rental.id);
    if (error) { setBusy(false); return toast.error(error.message); }
    if (sendToRepair) {
      await supabase.from("bikes").update({ status: "maintenance", repair_note: repairNote.trim() || "Требуется ремонт" }).eq("id", rental.bike_id);
    }

    {
      const { data: rr } = await supabase.from("rentals").select("battery_ids").eq("id", rental.id).maybeSingle();
      const battIds: string[] = Array.isArray((rr as any)?.battery_ids) ? (rr as any).battery_ids : [];
      if (battIds.length) {
        await (supabase as any).from("batteries").update({ status: "available" }).in("id", battIds);
      }
    }
    setBusy(false);
    toast.success("Возврат оформлен, акт сохранён в документы");
    onDone();
  };


  return (
    <Dialog open={!!rental} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Оформить возврат</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="text-sm text-muted-foreground">Залог по договору: <b>{fmtMoney(rental.deposit)}</b></div>
          <div className="space-y-2"><Label>Сколько возвращаем клиенту, ₽</Label><Input type="number" step="0.01" value={depositReturned} onChange={(e) => setDepositReturned(e.target.value)} /></div>
          <div className="space-y-2"><Label>Удержание за поломки, ₽</Label><Input type="number" step="0.01" value={damage} onChange={(e) => setDamage(e.target.value)} /></div>
          {(Number(damage) || 0) + (Number(otherCharge) || 0) > 0 && (
            <div className="space-y-2">
              <Label>Способ оплаты штрафа</Label>
              <PaymentPicker value={damagePayment} splits={damageSplits}
                total={(Number(damage) || 0) + (Number(otherCharge) || 0)}
                onChange={(v, sp) => { setDamagePayment(v); setDamageSplits(sp); }} />
            </div>
          )}
          <div className="space-y-2"><Label>Прочие расходы, ₽ (если залога не хватило)</Label><Input type="number" step="0.01" value={otherCharge} onChange={(e) => setOtherCharge(e.target.value)} /></div>
          <div className="rounded-md border p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input type="checkbox" checked={sendToRepair} onChange={(e) => setSendToRepair(e.target.checked)} />
              Отправить велосипед в ремонт
            </label>
            <p className="text-xs text-muted-foreground">
              {sendToRepair ? "Велосипед пойдёт в очередь ремонта, заявка создастся автоматически." : "Иначе велосипед сразу станет доступен к сдаче."}
            </p>
            {sendToRepair && (
              <Textarea
                value={repairNote}
                onChange={(e) => setRepairNote(e.target.value)}
                rows={2}
                placeholder="Что нужно сделать (например: заменить тормозные колодки)"
              />
            )}
          </div>
          <Button onClick={submit} disabled={busy} className="w-full">{busy ? "..." : "Подтвердить возврат"}</Button>

        </div>
      </DialogContent>
    </Dialog>
  );
}
