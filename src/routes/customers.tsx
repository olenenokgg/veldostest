import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/lib/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Trash2, Pencil, History, FileText, Plus, Download, Upload } from "lucide-react";
import { fmtDate, fmtDateTime, fmtMoney, periodLabel, maskPhone } from "@/lib/format";
import { toast } from "sonner";
import * as XLSX from "xlsx";


export const Route = createFileRoute("/customers")({ component: () => <AppShell><CustomersPage /></AppShell> });

const PAYMENT_SOURCES = [
  { value: "yandex_pro", label: "Яндекс.Про" },
  { value: "qr", label: "QR" },
  { value: "transfer", label: "Перевод" },
  { value: "cash", label: "Наличные" },
];
const sourceLabel = (s?: string | null) => PAYMENT_SOURCES.find((x) => x.value === s)?.label ?? "—";

function CustomersPage() {
  const [q, setQ] = useState("");
  const { isOwner } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<any | null>(null);
  const [creating, setCreating] = useState(false);
  const [history, setHistory] = useState<any | null>(null);
  const [importing, setImporting] = useState(false);


  const { data } = useQuery({
    queryKey: ["customers-list-all"],
    queryFn: async () => {
      // 1) Полный список клиентов из таблицы customers (созданы при оформлении аренд)
      const { data: allCustomers, error: cErr } = await supabase
        .from("customers").select("*");
      if (cErr) throw cErr;

      // 2) Все профили + роли — чтобы определить «зарегистрированных клиентов» (без сотруднических ролей)
      const [{ data: profiles }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("id, full_name, created_at"),
        supabase.from("user_roles").select("user_id, role"),
      ]);
      const rolesByUser = new Map<string, string[]>();
      (roles ?? []).forEach((r: any) => {
        const arr = rolesByUser.get(r.user_id) ?? [];
        arr.push(r.role);
        rolesByUser.set(r.user_id, arr);
      });
      const STAFF = new Set(["owner", "manager", "repair_master"]);
      const registered = (profiles ?? [])
        .filter((p: any) => !(rolesByUser.get(p.id) ?? []).some((r) => STAFF.has(r)))
        .map((p: any) => ({
          id: p.id,
          full_name: p.full_name,
          phone: null,
          notes: "Зарегистрированный пользователь",
          created_at: p.created_at,
          _registered: true,
          _roles: rolesByUser.get(p.id) ?? [],
        }));

      // Объединяем — у одного id из customers нет связи с auth, поэтому дубликатов почти не будет
      const map = new Map<string, any>();
      [...(allCustomers ?? []), ...registered].forEach((c: any) => {
        if (!map.has(c.id)) map.set(c.id, c);
      });
      return Array.from(map.values()).sort((a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    },
  });

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return data ?? [];
    return (data ?? []).filter((c: any) =>
      (c.full_name ?? "").toLowerCase().includes(s) ||
      (c.phone ?? "").toLowerCase().includes(s));
  }, [data, q]);

  const remove = async (id: string) => {
    if (!confirm("Удалить клиента?")) return;
    const { error } = await supabase.from("customers").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["customers-list-all"] });
    toast.success("Удалено");
  };

  const exportXlsx = () => {
    const rows = (data ?? []).map((c: any) => ({
      "ФИО": c.full_name ?? "",
      "Телефон": c.phone ?? "",
      "Доп. телефон": c.additional_phone ?? "",
      "Дата рождения": c.birth_date ?? "",
      "Тип документа": c.passport_type ?? "",
      "Серия и номер": c.passport_series_number ?? "",
      "Кем выдан": c.passport_issued_by ?? "",
      "Когда выдан": c.passport_issued_date ?? "",
      "Адрес регистрации": c.registration_address ?? "",
      "Фактический адрес": c.actual_address ?? "",
      "Заметки": c.notes ?? "",
      "Добавлен": c.created_at ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Клиенты");
    XLSX.writeFile(wb, `clients_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Клиенты</h1>
          <p className="text-muted-foreground mt-1">База клиентов проката и сервиса.</p>
        </div>
        {isOwner && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4 mr-1" />Новый клиент</Button>
            <Button variant="outline" onClick={exportXlsx}><Download className="h-4 w-4 mr-1" />Экспорт Excel</Button>
            <Button variant="outline" onClick={() => setImporting(true)}><Upload className="h-4 w-4 mr-1" />Импорт Excel</Button>
          </div>
        )}
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по имени или телефону…" className="pl-9" />
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Имя</TableHead>
              <TableHead>Телефон</TableHead>
              <TableHead>Заметки</TableHead>
              <TableHead>Роль</TableHead>
              <TableHead>Добавлен</TableHead>
              <TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {filtered.map((c: any) => (
                <TableRow key={c.id} className="cursor-pointer" onClick={() => setHistory(c)}>
                  <TableCell className="font-medium">
                    {c.full_name ?? <span className="text-muted-foreground">Без имени</span>}
                    {c._registered && <Badge variant="secondary" className="ml-2">Зарегистрирован</Badge>}
                  </TableCell>
                  <TableCell>{isOwner ? (c.phone ?? "—") : maskPhone(c.phone)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground max-w-[260px]">{c.notes ?? ""}</TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    {c._registered && isOwner ? (
                      <RoleSelect uid={c.id} current={(c._roles?.[0]) ?? "client"} onChanged={() => qc.invalidateQueries({ queryKey: ["customers-list-all"] })} />
                    ) : (
                      <span className="text-muted-foreground text-sm">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{fmtDate(c.created_at)}</TableCell>
                  <TableCell className="text-right space-x-1" onClick={(e) => e.stopPropagation()}>
                    <Button size="icon" variant="ghost" onClick={() => setHistory(c)} title="Карточка клиента"><History className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => setEditing(c)} title="Редактировать"><Pencil className="h-4 w-4" /></Button>
                    {isOwner && !c._registered && (
                      <Button size="icon" variant="ghost" onClick={() => remove(c.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Клиентов не найдено</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {editing && <EditCustomerDialog key={editing.id} customer={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); qc.invalidateQueries({ queryKey: ["customers-list-all"] }); }} />}
      {creating && <EditCustomerDialog key="__new" customer={{}} onClose={() => setCreating(false)} onDone={() => { setCreating(false); qc.invalidateQueries({ queryKey: ["customers-list-all"] }); }} />}
      {importing && <ImportCustomersDialog onClose={() => setImporting(false)} onDone={() => { setImporting(false); qc.invalidateQueries({ queryKey: ["customers-list-all"] }); }} />}
      <HistoryDialog customer={history} onClose={() => setHistory(null)} />
    </div>
  );
}

function RoleSelect({ uid, current, onChanged }: { uid: string; current: string; onChanged: () => void }) {
  const apply = async (val: string) => {
    await supabase.from("user_roles").delete().eq("user_id", uid);
    if (val !== "client") {
      const { error } = await supabase.from("user_roles").insert({ user_id: uid, role: val as any });
      if (error) return toast.error(error.message);
    }
    toast.success("Роль обновлена");
    onChanged();
  };
  return (
    <Select defaultValue={current} onValueChange={apply}>
      <SelectTrigger className="w-44 h-8 text-xs"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="client">Клиент</SelectItem>
        <SelectItem value="manager">Менеджер</SelectItem>
        <SelectItem value="repair_master">Мастер по ремонту</SelectItem>
        <SelectItem value="owner">Владелец</SelectItem>
      </SelectContent>
    </Select>
  );
}

function EditCustomerDialog({ customer, onClose, onDone }: { customer: any; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(customer?.full_name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [additionalPhone, setAdditionalPhone] = useState(customer?.additional_phone ?? "");
  const [birthDate, setBirthDate] = useState(customer?.birth_date ?? "");
  const [passportType, setPassportType] = useState<string>(customer?.passport_type ?? "Паспорт РФ");
  const [passportSn, setPassportSn] = useState(customer?.passport_series_number ?? "");
  const [passportIssuedBy, setPassportIssuedBy] = useState(customer?.passport_issued_by ?? "");
  const [passportIssuedDate, setPassportIssuedDate] = useState(customer?.passport_issued_date ?? "");
  const [regAddress, setRegAddress] = useState(customer?.registration_address ?? "");
  const [actualAddress, setActualAddress] = useState(customer?.actual_address ?? "");
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const isCustomPassport = passportType !== "Паспорт РФ";

  if (!customer) return null;
  const isNew = !customer.id;

  const save = async () => {
    if (!name.trim()) { toast.error("Укажите ФИО"); return; }
    setBusy(true);
    const payload: any = {
      full_name: name,
      phone: phone || null,
      additional_phone: additionalPhone || null,
      birth_date: birthDate || null,
      passport_type: passportType || "Паспорт РФ",
      passport_series_number: passportSn || null,
      passport_issued_by: passportIssuedBy || null,
      passport_issued_date: passportIssuedDate || null,
      registration_address: regAddress || null,
      actual_address: actualAddress || null,
      notes: notes || null,
    };
    const { error } = isNew
      ? await supabase.from("customers").insert(payload)
      : await supabase.from("customers").update(payload).eq("id", customer.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Сохранено"); onDone();
  };

  return (
    <Dialog open={!!customer} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{isNew ? "Новый клиент" : "Редактировать клиента"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-2"><Label>ФИО</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Телефон</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            <div className="space-y-2"><Label>Доп. телефон</Label><Input value={additionalPhone} onChange={(e) => setAdditionalPhone(e.target.value)} placeholder="+7..., имя контакта" /></div>
          </div>
          <div className="space-y-2"><Label>Дата рождения</Label><Input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Тип документа</Label>
              <Select
                value={isCustomPassport ? "other" : "Паспорт РФ"}
                onValueChange={(v) => setPassportType(v === "other" ? (isCustomPassport ? passportType : "") : "Паспорт РФ")}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Паспорт РФ">Паспорт РФ</SelectItem>
                  <SelectItem value="other">Иной</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {isCustomPassport && (
              <div className="space-y-2"><Label>Название документа</Label><Input value={passportType} onChange={(e) => setPassportType(e.target.value)} placeholder="напр., Загранпаспорт" /></div>
            )}
          </div>
          <div className="space-y-2"><Label>{passportType || "Документ"} (серия и номер)</Label><Input value={passportSn} onChange={(e) => setPassportSn(e.target.value)} /></div>
          <div className="space-y-2"><Label>Кем выдан</Label><Input value={passportIssuedBy} onChange={(e) => setPassportIssuedBy(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label>Когда выдан</Label><Input type="date" value={passportIssuedDate} onChange={(e) => setPassportIssuedDate(e.target.value)} /></div>
            <div className="space-y-2"><Label>Адрес регистрации</Label><Input value={regAddress} onChange={(e) => setRegAddress(e.target.value)} /></div>
          </div>
          <div className="space-y-2"><Label>Фактический адрес проживания</Label><Input value={actualAddress} onChange={(e) => setActualAddress(e.target.value)} /></div>
          <div className="space-y-2"><Label>Заметки</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} /></div>
          <Button onClick={save} disabled={busy} className="w-full">{busy ? "..." : "Сохранить"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function HistoryDialog({ customer, onClose }: { customer: any; onClose: () => void }) {
  const { isOwner } = useAuth();
  const { data } = useQuery({
    queryKey: ["customer-history", customer?.id],
    enabled: !!customer,
    queryFn: async () => {
      const [r, rep] = await Promise.all([
        supabase
          .from("rentals")
          .select("*, bike:bikes(model,serial_number)")
          .eq("customer_id", customer.id)
          .order("created_at", { ascending: false }),
        supabase.from("repairs").select("id,created_at,description,parts_cost,labor_cost,status").eq("customer_id", customer.id).order("created_at", { ascending: false }),
      ]);
      return { rentals: r.data ?? [], repairs: rep.data ?? [] };
    },
  });

  if (!customer) return null;
  return (
    <Dialog open={!!customer} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Карточка клиента: {customer.full_name}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <Info label="Телефон" value={isOwner ? (customer.phone ?? "—") : maskPhone(customer.phone)} />
            <Info label="Доп. телефон" value={isOwner ? (customer.additional_phone ?? "—") : maskPhone(customer.additional_phone)} />
            <Info label="Дата рождения" value={customer.birth_date ? fmtDate(customer.birth_date) : "—"} />
            {isOwner && <Info label="Паспорт" value={customer.passport_series_number ?? "—"} />}
            {isOwner && <Info label="Когда выдан" value={customer.passport_issued_date ? fmtDate(customer.passport_issued_date) : "—"} />}
            {isOwner && <Info label="Кем выдан" value={customer.passport_issued_by ?? "—"} />}
            {isOwner && <Info label="Адрес регистрации" value={customer.registration_address ?? "—"} />}
            {isOwner && <Info label="Фактический адрес" value={customer.actual_address ?? "—"} />}
            <Info label="Добавлен" value={fmtDate(customer.created_at)} />
          </div>
          {customer.notes && (
            <div>
              <div className="text-xs text-muted-foreground mb-1">Заметки по клиенту</div>
              <div className="bg-muted rounded p-3 text-sm whitespace-pre-wrap">{customer.notes}</div>
            </div>
          )}
          <div>
            <h3 className="font-semibold mb-2">Аренды ({data?.rentals.length ?? 0})</h3>
            <div className="text-sm">
              <Accordion type="multiple" className="w-full">
                {(data?.rentals ?? []).map((r: any) => <RentalHistoryItem key={r.id} rental={r} />)}
              </Accordion>
              {(data?.rentals ?? []).length === 0 && <p className="text-muted-foreground">Нет</p>}
            </div>
          </div>
          <div>
            <h3 className="font-semibold mb-2">Ремонты ({data?.repairs.length ?? 0})</h3>
            <div className="space-y-1 text-sm">
              {(data?.repairs ?? []).map((r: any) => (
                <div key={r.id} className="flex justify-between border-b py-1">
                  <span>{fmtDate(r.created_at)} · {r.description}</span>
                  <span>{fmtMoney(Number(r.parts_cost) + Number(r.labor_cost))}</span>
                </div>
              ))}
              {(data?.repairs ?? []).length === 0 && <p className="text-muted-foreground">Нет</p>}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RentalHistoryItem({ rental }: { rental: any }) {
  const docs = Array.isArray(rental.documents) ? rental.documents : [];
  const { data: urls } = useQuery({
    queryKey: ["customer-rental-doc-urls", rental.id],
    enabled: docs.length > 0,
    queryFn: async () => {
      const out: Record<string, string> = {};
      await Promise.all(docs.map(async (d: any) => {
        const { data } = await supabase.storage.from("rental-docs").createSignedUrl(d.path, 60 * 60);
        if (data?.signedUrl) out[d.path] = data.signedUrl;
      }));
      return out;
    },
  });
  const isReturned = rental.status === "returned";
  const isImage = (name: string) => /\.(jpe?g|png|gif|webp|heic|bmp)$/i.test(name);

  return (
    <AccordionItem value={rental.id}>
      <AccordionTrigger className="hover:no-underline">
        <div className="flex flex-1 items-center justify-between gap-3 pr-3 text-left">
          <div>
            <div className="font-medium">{rental.contract_number ? `Договор № ${rental.contract_number}` : "Аренда без номера договора"}</div>
            <div className="text-xs text-muted-foreground">{fmtDate(rental.created_at)} · {rental.bike?.model ?? "Велосипед"}</div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={isReturned ? "secondary" : "default"}>{isReturned ? "Возвращён" : "Активна"}</Badge>
            <span className="font-medium whitespace-nowrap">{fmtMoney(rental.amount_paid)}</span>
          </div>
        </div>
      </AccordionTrigger>
      <AccordionContent>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Info label="Велосипед" value={`${rental.bike?.model ?? "—"} · ${rental.bike?.serial_number ?? "—"}`} />
            <Info label="Период" value={periodLabel(rental.period)} />
            <Info label="Начало аренды" value={fmtDateTime(rental.start_date)} />
            <Info label="Возврат до" value={fmtDateTime(rental.end_date)} />
            <Info label="Источник оплаты" value={sourceLabel(rental.payment_source)} />
            <Info label="Залог" value={fmtMoney(rental.deposit)} />
            {isReturned && <Info label="Дата возврата" value={fmtDateTime(rental.returned_at)} />}
            {isReturned && <Info label="Возвращено залога" value={fmtMoney(rental.deposit_returned)} />}
            {isReturned && <Info label="Удержано за поломки" value={fmtMoney(rental.damage_charge)} />}
          </div>
          {rental.notes && (
            <div>
              <div className="text-xs text-muted-foreground mb-1">Заметки по аренде</div>
              <div className="bg-muted rounded p-3 whitespace-pre-wrap">{rental.notes}</div>
            </div>
          )}
          <div>
            <div className="text-xs text-muted-foreground mb-2">Документы и фото ({docs.length})</div>
            {docs.length === 0 && <p className="text-muted-foreground">Не прикреплены</p>}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {docs.map((d: any) => {
                const url = urls?.[d.path];
                return (
                  <a key={d.path} href={url} target="_blank" rel="noreferrer" className="block border rounded overflow-hidden hover:border-primary transition">
                    {url && isImage(d.name) ? (
                      <img src={url} alt={d.name} className="w-full h-28 object-cover" />
                    ) : (
                      <div className="h-28 flex flex-col items-center justify-center bg-muted text-xs p-2 text-center">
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
      </AccordionContent>
    </AccordionItem>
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
