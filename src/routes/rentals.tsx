import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { fmtMoney, fmtDateTime, periodLabel, periodDays, maskPhone } from "@/lib/format";
import { Plus, Check, Trash2, Clock, FileText } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { DocsUpload, type DocItem } from "@/components/docs-upload";
import { useLocationCtx } from "@/lib/location-context";
// PDF helpers loaded lazily to avoid SSR issues

export const Route = createFileRoute("/rentals")({ component: () => <AppShell><RentalsPage /></AppShell> });

const PAYMENT_SOURCES = [
  { value: "yandex_pro", label: "Яндекс.Про" },
  { value: "qr", label: "QR" },
  { value: "transfer", label: "Перевод" },
  { value: "cash", label: "Наличные" },
];
const sourceLabel = (s?: string | null) => PAYMENT_SOURCES.find((x) => x.value === s)?.label ?? "—";

function RentalsPage() {
  const qc = useQueryClient();
  const { isOwner } = useAuth();
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"active" | "archive">("active");
  const [returning, setReturning] = useState<any | null>(null);
  const [extending, setExtending] = useState<any | null>(null);
  const [viewing, setViewing] = useState<any | null>(null);

  const { data: rentals } = useQuery({
    queryKey: ["rentals", locationId ?? cityId, cityLocationIds.join(",")],
    queryFn: async () => {
      let q = supabase
        .from("rentals")
        .select("*, bike:bikes!inner(model,serial_number,location_id), customer:customers(full_name,phone)")
        .order("created_at", { ascending: false });
      if (locationId) {
        q = q.eq("bike.location_id", locationId);
      } else if (cityLocationIds.length > 0) {
        q = q.in("bike.location_id", cityLocationIds);
      } else {
        return [];
      }
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  const list = (rentals ?? []).filter((r: any) => (tab === "archive" ? r.archived : !r.archived));

  const remove = async (id: string) => {
    if (!confirm("Удалить аренду безвозвратно?")) return;
    const { error } = await supabase.from("rentals").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["rentals"] });
    toast.success("Удалено");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Аренды</h1>
          <p className="text-muted-foreground mt-1">Управление прокатом велосипедов</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" /> Новая аренда</Button></DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Новая аренда</DialogTitle></DialogHeader>
            <NewRentalForm onDone={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["rentals"] }); qc.invalidateQueries({ queryKey: ["bikes"] }); qc.invalidateQueries({ queryKey: ["customers-list"] }); }} />
          </DialogContent>
        </Dialog>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as any)}>
        <TabsList>
          <TabsTrigger value="active">Активные</TabsTrigger>
          <TabsTrigger value="archive">Архив</TabsTrigger>
        </TabsList>
        <TabsContent value={tab} className="mt-4">
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>№ договора</TableHead>
                    <TableHead>Клиент</TableHead>
                    <TableHead>Велосипед</TableHead>
                    <TableHead>Период</TableHead>
                    <TableHead>Начало</TableHead>
                    <TableHead>Возврат до / факт</TableHead>
                    <TableHead>Оплачено</TableHead>
                    <TableHead>Залог</TableHead>
                    <TableHead>Источник</TableHead>
                    <TableHead>Статус</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((r: any) => {
                    const overdue = r.status === "active" && new Date(r.end_date) < new Date();
                    return (
                      <TableRow key={r.id} className="cursor-pointer" onClick={() => setViewing(r)}>
                        <TableCell className="font-mono text-xs">{r.contract_number ?? "—"}</TableCell>
                        <TableCell>
                          <div className="font-medium">{r.customer?.full_name ?? "Клиент"}</div>
                          <div className="text-xs text-muted-foreground">{isOwner ? (r.customer?.phone ?? "") : maskPhone(r.customer?.phone)}</div>
                          {r.notes && <div className="text-xs italic text-amber-600 mt-1">📝 {r.notes}</div>}
                        </TableCell>
                        <TableCell>{r.bike?.model}<div className="text-xs text-muted-foreground">{r.bike?.serial_number}</div></TableCell>
                        <TableCell>{periodLabel(r.period)}</TableCell>
                        <TableCell className="text-xs">{fmtDateTime(r.start_date)}</TableCell>
                        <TableCell className="text-xs">
                          {r.status === "returned" ? (
                            <span className="text-muted-foreground">Возвращён: {fmtDateTime(r.returned_at)}</span>
                          ) : fmtDateTime(r.end_date)}
                        </TableCell>
                        <TableCell>{fmtMoney(r.amount_paid)}</TableCell>
                        <TableCell className="text-xs">
                          {Number(r.deposit) > 0 ? (
                            <>
                              <div>{fmtMoney(r.deposit)}</div>
                              {r.status === "returned" && (
                                <div className="text-muted-foreground">
                                  возврат: {fmtMoney(r.deposit_returned)}
                                  {Number(r.damage_charge) > 0 && <>, ущерб: {fmtMoney(r.damage_charge)}</>}
                                </div>
                              )}
                            </>
                          ) : "—"}
                        </TableCell>
                        <TableCell className="text-xs">{sourceLabel(r.payment_source)}</TableCell>
                        <TableCell>
                          {r.status === "returned" ? <Badge variant="secondary">Возвращён</Badge>
                            : overdue ? <Badge variant="destructive">Просрочка</Badge>
                            : <Badge>Активна</Badge>}
                        </TableCell>
                        <TableCell className="text-right space-x-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {(Array.isArray(r.documents) && r.documents.length > 0) && (
                            <Button size="icon" variant="ghost" onClick={() => setViewing(r)} title="Документы">
                              <FileText className="h-4 w-4" />
                            </Button>
                          )}
                          {r.status === "active" && (
                            <>
                              <Button size="sm" variant="outline" onClick={() => setExtending(r)}>
                                <Clock className="h-3.5 w-3.5 mr-1" />Продлить
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => setReturning(r)}>
                                <Check className="h-4 w-4 mr-1" />Возврат
                              </Button>
                            </>
                          )}
                          {isOwner && (
                            <Button size="icon" variant="ghost" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {list.length === 0 && (
                    <TableRow><TableCell colSpan={11} className="text-center text-muted-foreground py-8">{tab === "archive" ? "Архив пуст" : "Активных аренд нет"}</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <ReturnDialog rental={returning} onClose={() => setReturning(null)} onDone={() => { setReturning(null); qc.invalidateQueries({ queryKey: ["rentals"] }); qc.invalidateQueries({ queryKey: ["bikes"] }); }} />
      <ExtendDialog rental={extending} onClose={() => setExtending(null)} onDone={() => { setExtending(null); qc.invalidateQueries({ queryKey: ["rentals"] }); }} />
      <RentalDetailsDialog rental={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}

function ReturnDialog({ rental, onClose, onDone }: { rental: any; onClose: () => void; onDone: () => void }) {
  const [depositReturned, setDepositReturned] = useState("");
  const [damage, setDamage] = useState("0");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (rental) { setDepositReturned(String(rental.deposit ?? 0)); setDamage("0"); }
  }, [rental]);

  if (!rental) return null;

  const submit = async () => {
    setBusy(true);
    const { error } = await supabase.from("rentals").update({
      status: "returned",
      returned_at: new Date().toISOString(),
      archived: true,
      deposit_returned: Number(depositReturned) || 0,
      damage_charge: Number(damage) || 0,
    }).eq("id", rental.id);
    if (error) { setBusy(false); return toast.error(error.message); }
    await supabase.from("bikes").update({ status: "available" }).eq("id", rental.bike_id);
    setBusy(false);
    toast.success("Возврат оформлен, перенесено в архив");
    onDone();
  };

  return (
    <Dialog open={!!rental} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Оформить возврат</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="text-sm text-muted-foreground">Залог по договору: <b>{fmtMoney(rental.deposit)}</b></div>
          <div className="space-y-2">
            <Label>Сколько возвращаем клиенту, ₽</Label>
            <Input type="number" step="0.01" value={depositReturned} onChange={(e) => setDepositReturned(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Удержание за поломки, ₽</Label>
            <Input type="number" step="0.01" value={damage} onChange={(e) => setDamage(e.target.value)} />
          </div>
          <div className="text-xs text-muted-foreground">
            Удержано из залога: {fmtMoney((Number(rental.deposit) || 0) - (Number(depositReturned) || 0))}
          </div>
          <Button onClick={submit} disabled={busy} className="w-full">{busy ? "..." : "Подтвердить возврат"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ExtendDialog({ rental, onClose, onDone }: { rental: any; onClose: () => void; onDone: () => void }) {
  const [days, setDays] = useState("7");
  const [extra, setExtra] = useState("0");
  const [busy, setBusy] = useState(false);

  if (!rental) return null;

  const submit = async () => {
    setBusy(true);
    const newEnd = new Date(new Date(rental.end_date).getTime() + (Number(days) || 0) * 86400_000).toISOString();
    const { error } = await supabase.from("rentals").update({
      end_date: newEnd,
      amount_paid: Number(rental.amount_paid) + (Number(extra) || 0),
    }).eq("id", rental.id);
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
          <Button onClick={submit} disabled={busy} className="w-full">{busy ? "..." : "Продлить"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RentalDetailsDialog({ rental, onClose }: { rental: any; onClose: () => void }) {
  const { isOwner } = useAuth();
  const { data: urls } = useQuery({
    queryKey: ["rental-doc-urls", rental?.id],
    enabled: !!rental && Array.isArray(rental?.documents) && rental.documents.length > 0,
    queryFn: async () => {
      const docs: DocItem[] = rental.documents;
      const out: Record<string, string> = {};
      await Promise.all(docs.map(async (d) => {
        const { data } = await supabase.storage.from("rental-docs").createSignedUrl(d.path, 60 * 60);
        if (data?.signedUrl) out[d.path] = data.signedUrl;
      }));
      return out;
    },
  });

  if (!rental) return null;
  const docs: DocItem[] = Array.isArray(rental.documents) ? rental.documents : [];
  const isImage = (name: string) => /\.(jpe?g|png|gif|webp|heic|bmp)$/i.test(name);

  return (
    <Dialog open={!!rental} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Аренда {rental.contract_number ? `№ ${rental.contract_number}` : ""}</DialogTitle></DialogHeader>
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <Info label="Клиент" value={rental.customer?.full_name ?? "—"} />
            <Info label="Телефон" value={isOwner ? (rental.customer?.phone ?? "—") : maskPhone(rental.customer?.phone)} />
            <Info label="Велосипед" value={`${rental.bike?.model ?? ""} · ${rental.bike?.serial_number ?? ""}`} />
            <Info label="Период" value={periodLabel(rental.period)} />
            <Info label="Начало" value={fmtDateTime(rental.start_date)} />
            <Info label="Возврат до" value={fmtDateTime(rental.end_date)} />
            <Info label="Оплачено" value={fmtMoney(rental.amount_paid)} />
            <Info label="Залог" value={fmtMoney(rental.deposit)} />
            <Info label="Источник оплаты" value={sourceLabel(rental.payment_source)} />
            <Info label="Статус" value={rental.status === "returned" ? "Возвращён" : "Активна"} />
            {rental.status === "returned" && <>
              <Info label="Дата возврата" value={fmtDateTime(rental.returned_at)} />
              <Info label="Возвращено залога" value={fmtMoney(rental.deposit_returned)} />
              <Info label="Удержано за поломки" value={fmtMoney(rental.damage_charge)} />
            </>}
          </div>
          {rental.notes && (
            <div>
              <div className="text-xs text-muted-foreground mb-1">Заметки</div>
              <div className="bg-muted rounded p-3 whitespace-pre-wrap">{rental.notes}</div>
            </div>
          )}
          <div>
            <div className="text-xs text-muted-foreground mb-2">Документы и фото ({docs.length})</div>
            {docs.length === 0 && <p className="text-muted-foreground">Не прикреплены</p>}
            <div className="grid grid-cols-3 gap-2">
              {docs.map((d) => {
                const url = urls?.[d.path];
                return (
                  <a key={d.path} href={url} target="_blank" rel="noreferrer" className="block border rounded overflow-hidden hover:border-primary transition">
                    {url && isImage(d.name) ? (
                      <img src={url} alt={d.name} className="w-full h-32 object-cover" />
                    ) : (
                      <div className="h-32 flex flex-col items-center justify-center bg-muted text-xs p-2 text-center">
                        <FileText className="h-6 w-6 mb-1" />
                        <span className="truncate w-full">{d.name}</span>
                      </div>
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Info({ label, value }: { label: string; value: any }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}

function NewRentalForm({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [passportSn, setPassportSn] = useState("");
  const [passportIssuedBy, setPassportIssuedBy] = useState("");
  const [passportIssuedDate, setPassportIssuedDate] = useState("");
  const [regAddress, setRegAddress] = useState("");
  const [actualAddress, setActualAddress] = useState("");
  const [additionalPhone, setAdditionalPhone] = useState("");
  const [contractNumber, setContractNumber] = useState("");
  const [paymentSource, setPaymentSource] = useState("cash");
  const [bikeId, setBikeId] = useState("");
  const [period, setPeriod] = useState("week_1");
  const [amount, setAmount] = useState("");
  const [deposit, setDeposit] = useState("0");
  const [notes, setNotes] = useState("");
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [busy, setBusy] = useState(false);

  const { data: bikes } = useQuery({
    queryKey: ["bikes-available", locationId ?? cityId],
    queryFn: async () => {
      let q = supabase.from("bikes").select("id,model,serial_number,frame_number,motor_number,color,estimated_value,battery_count,location_id").eq("status", "available").order("model");
      if (locationId) q = q.eq("location_id", locationId);
      else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
      else return [];
      const { data } = await q;
      return data ?? [];
    },
  });

  const { data: customers } = useQuery({
    queryKey: ["customers-list"],
    queryFn: async () => (await supabase.from("customers").select("id,full_name,phone,birth_date,passport_series_number,passport_issued_by,passport_issued_date,registration_address,actual_address,additional_phone").order("full_name")).data ?? [],
  });

  // авто-подставка существующего клиента по телефону
  useEffect(() => {
    if (!customerPhone || !customers) return;
    const found = customers.find((c: any) => (c.phone ?? "").replace(/\D/g, "") === customerPhone.replace(/\D/g, ""));
    if (found) {
      if (!customerName) setCustomerName(found.full_name);
      if (!birthDate && found.birth_date) setBirthDate(found.birth_date);
      if (!passportSn && found.passport_series_number) setPassportSn(found.passport_series_number);
      if (!passportIssuedBy && found.passport_issued_by) setPassportIssuedBy(found.passport_issued_by);
      if (!passportIssuedDate && found.passport_issued_date) setPassportIssuedDate(found.passport_issued_date);
      if (!regAddress && found.registration_address) setRegAddress(found.registration_address);
      if (!actualAddress && found.actual_address) setActualAddress(found.actual_address);
      if (!additionalPhone && found.additional_phone) setAdditionalPhone(found.additional_phone);
    }
  }, [customerPhone, customers]);

  const generateAndAttachDocuments = async (rentalId: string, existingDocs: DocItem[], contractData: any) => {
    const { buildContractPdfBlob, buildHandoverPdfBlob } = await import("@/lib/contract-pdf");
    const [contractBlob, handoverBlob] = await Promise.all([
      buildContractPdfBlob(contractData),
      buildHandoverPdfBlob(contractData),
    ]);

    const stamp = Date.now();
    const safeNumber = String(contractData.contractNumber || stamp).replace(/[^a-zA-Zа-яА-Я0-9_-]/g, "_");
    const generatedDocs: DocItem[] = [
      { name: `Договор_${safeNumber}.pdf`, path: `rentals/${rentalId}/contract-${stamp}.pdf` },
      { name: `Акт_приёма-передачи_${safeNumber}.pdf`, path: `rentals/${rentalId}/handover-${stamp}.pdf` },
    ];

    const uploads = [
      supabase.storage.from("rental-docs").upload(generatedDocs[0].path, contractBlob, { contentType: "application/pdf", upsert: true }),
      supabase.storage.from("rental-docs").upload(generatedDocs[1].path, handoverBlob, { contentType: "application/pdf", upsert: true }),
    ];
    const results = await Promise.all(uploads);
    const uploadError = results.find((r) => r.error)?.error;
    if (uploadError) throw uploadError;

    const { error: updateError } = await supabase
      .from("rentals")
      .update({ documents: [...existingDocs, ...generatedDocs] as any })
      .eq("id", rentalId);
    if (updateError) throw updateError;

    qc.invalidateQueries({ queryKey: ["rentals"] });
    qc.invalidateQueries({ queryKey: ["rental-doc-urls", rentalId] });
    toast.success("PDF договор и акт добавлены во вложения аренды");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const customerPayload: any = {
        full_name: customerName,
        phone: customerPhone || null,
        birth_date: birthDate || null,
        passport_series_number: passportSn || null,
        passport_issued_by: passportIssuedBy || null,
        passport_issued_date: passportIssuedDate || null,
        registration_address: regAddress || null,
        actual_address: actualAddress || null,
        additional_phone: additionalPhone || null,
      };
      let customerId: string | null = null;
      if (customerPhone) {
        const found = (customers ?? []).find((c: any) => (c.phone ?? "").replace(/\D/g, "") === customerPhone.replace(/\D/g, ""));
        if (found) customerId = found.id;
      }
      if (!customerId) {
        const { data: c, error: cErr } = await supabase
          .from("customers").insert(customerPayload).select().single();
        if (cErr) throw cErr;
        customerId = c.id;
      } else {
        await supabase.from("customers").update(customerPayload).eq("id", customerId);
      }

      const bike = (bikes ?? []).find((b: any) => b.id === bikeId);
      const startDate = new Date();
      const endDate = new Date(startDate.getTime() + periodDays(period) * 86400_000);

      const contractData = {
        contractNumber: contractNumber || "—",
        date: startDate,
        city: "Москва",
        customer: customerPayload,
        bike: {
          model: bike?.model ?? "",
          serial_number: bike?.serial_number,
          frame_number: bike?.frame_number,
          motor_number: bike?.motor_number,
          color: bike?.color,
          estimated_value: bike?.estimated_value,
          battery_count: bike?.battery_count,
        },
        periodDays: periodDays(period),
        startDate,
        endDate,
        amount: Number(amount) || 0,
        deposit: Number(deposit) || 0,
      };

      const { data: rental, error: rErr } = await supabase.from("rentals").insert({
        bike_id: bikeId, customer_id: customerId, period: period as any,
        end_date: endDate.toISOString(), amount_paid: Number(amount) || 0,
        contract_number: contractNumber || null,
        payment_source: paymentSource,
        deposit: Number(deposit) || 0,
        notes: notes || null,
        documents: docs as any,
      }).select("id").single();
      if (rErr) throw rErr;

      const { error: bikeErr } = await supabase.from("bikes").update({ status: "rented" }).eq("id", bikeId);
      if (bikeErr) throw bikeErr;

      setBusy(false);
      toast.success("Аренда оформлена, PDF документы создаются");
      onDone();

      void generateAndAttachDocuments(rental.id, docs, contractData).catch((pdfErr: any) => {
        console.error("PDF generation failed", pdfErr);
        toast.error("Не удалось добавить PDF документы: " + (pdfErr?.message ?? ""));
      });
      return;
    } catch (err: any) {
      toast.error(err.message);
      setBusy(false);
    }
  };
      }

      const { error: rErr } = await supabase.from("rentals").insert({
        bike_id: bikeId, customer_id: customerId, period: period as any,
        end_date: endDate.toISOString(), amount_paid: Number(amount) || 0,
        contract_number: contractNumber || null,
        payment_source: paymentSource,
        deposit: Number(deposit) || 0,
        notes: notes || null,
        documents: [...docs, ...generatedDocs] as any,
      });
      if (rErr) throw rErr;
      await supabase.from("bikes").update({ status: "rented" }).eq("id", bikeId);
      toast.success("Аренда оформлена, договор и акт прикреплены");
      onDone();
    } catch (err: any) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>№ договора</Label><Input value={contractNumber} onChange={(e) => setContractNumber(e.target.value)} placeholder="например, 2026-001" /></div>
        <div className="space-y-2">
          <Label>Источник оплаты</Label>
          <Select value={paymentSource} onValueChange={setPaymentSource}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {PAYMENT_SOURCES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Телефон клиента</Label><Input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="+7..." /></div>
        <div className="space-y-2"><Label>ФИО клиента</Label><Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} required /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Дата рождения</Label><Input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} /></div>
        <div className="space-y-2"><Label>Паспорт (серия и номер)</Label><Input value={passportSn} onChange={(e) => setPassportSn(e.target.value)} placeholder="0000 000000" /></div>
      </div>
      <div className="space-y-2"><Label>Кем выдан</Label><Input value={passportIssuedBy} onChange={(e) => setPassportIssuedBy(e.target.value)} placeholder="Кем выдан" /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Когда выдан</Label><Input type="date" value={passportIssuedDate} onChange={(e) => setPassportIssuedDate(e.target.value)} /></div>
        <div className="space-y-2"><Label>Адрес регистрации</Label><Input value={regAddress} onChange={(e) => setRegAddress(e.target.value)} placeholder="г. ..., ул. ..." /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2"><Label>Фактический адрес проживания</Label><Input value={actualAddress} onChange={(e) => setActualAddress(e.target.value)} placeholder="г. ..., ул. ..." /></div>
        <div className="space-y-2"><Label>Доп. телефон</Label><Input value={additionalPhone} onChange={(e) => setAdditionalPhone(e.target.value)} placeholder="+7..., имя контакта" /></div>
      </div>
      <div className="space-y-2">
        <Label>Велосипед</Label>
        <Select value={bikeId} onValueChange={setBikeId} required>
          <SelectTrigger><SelectValue placeholder="Выберите велосипед" /></SelectTrigger>
          <SelectContent>
            {(bikes ?? []).map((b: any) => (
              <SelectItem key={b.id} value={b.id}>
                {b.model} · №{b.serial_number ?? "—"}{b.frame_number ? ` · рама ${b.frame_number}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-2">
          <Label>Период</Label>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="week_1">1 неделя</SelectItem>
              <SelectItem value="week_2">2 недели</SelectItem>
              <SelectItem value="month_1">1 месяц</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2"><Label>Оплачено, ₽</Label><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} required /></div>
        <div className="space-y-2"><Label>Залог, ₽</Label><Input type="number" value={deposit} onChange={(e) => setDeposit(e.target.value)} /></div>
      </div>
      <div className="space-y-2"><Label>Заметки</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Условия, особенности клиента..." /></div>
      <div className="space-y-2">
        <Label>Документы (паспорт, договор)</Label>
        <DocsUpload value={docs} onChange={setDocs} folder="rentals" />
      </div>
      <Button type="submit" disabled={busy || !bikeId} className="w-full">{busy ? "..." : "Оформить аренду"}</Button>
    </form>
  );
}
