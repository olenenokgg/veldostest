import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtMoney, fmtDateTime } from "@/lib/format";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useLocationCtx } from "@/lib/location-context";
import { computeShift, computeCashBalance, moscowDayStart, type ShiftData } from "@/lib/shift-report";
import { Download, Lock, Wallet, Trash2 } from "lucide-react";
import { canViewShiftHistory } from "@/lib/shift-report-access";

export const Route = createFileRoute("/shift-report")({
  head: () => ({
    meta: [
      { title: "Отчёт за смену — Veldos" },
      { name: "description", content: "Ежедневный отчёт при закрытии смены: выдачи, возвраты, ремонты, продажи и касса." },
      { property: "og:title", content: "Отчёт за смену — Veldos" },
      { property: "og:description", content: "Ежедневный отчёт при закрытии смены и остаток в кассе." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AppShell><ShiftReportPage /></AppShell>,
});

const sb = supabase as any;

function lines(d: ShiftData, cash: number) {
  return [
    ["Выдачи", `${d.issues.count} шт. · ${fmtMoney(d.issues.amount)}`],
    ["Возвраты", `${d.returns.count} шт.${d.returns.amount ? " · удержания " + fmtMoney(d.returns.amount) : ""}`],
    ["Продления", `${d.extensions.count} шт. · ${fmtMoney(d.extensions.amount)}`],
    ["Ремонты", `${d.repairs.count} шт. · ${fmtMoney(d.repairs.amount)}`],
    ["Продажи запчастей", `${d.partSales.count} шт. · ${fmtMoney(d.partSales.amount)}`],
    ["Продажи вело", `${d.bikeSales.count} шт. · ${fmtMoney(d.bikeSales.amount)}`],
    ["Иные расходы", `${d.expenses.count} шт. · ${fmtMoney(d.expenses.amount)}`],
    ...(d.deposits ? [
      ["Залоги получены · наличные", `${d.deposits.received.count} шт. · ${fmtMoney(d.deposits.received.amount)}`],
      ["Залоги возвращены · наличные", `${d.deposits.returned.count} шт. · ${fmtMoney(d.deposits.returned.amount)}`],
      ...(d.deposits.withheld?.amount ? [["Удержано из залога (уже в кассе)", `${d.deposits.withheld.count} шт. · ${fmtMoney(d.deposits.withheld.amount)}`]] : []),
    ] : []),
    null,
    ["Qr", fmtMoney(d.pay.qr)],
    ["Карта", fmtMoney(d.pay.card)],
    ["Наличные", fmtMoney(d.pay.cash)],
    ...(d.pay.other ? [["Другое (Безналичные и пр.)", fmtMoney(d.pay.other)]] : []),
    ["Остаток в кассовом ящике", fmtMoney(cash)],
    ["Выручка", fmtMoney(d.revenue)],
  ] as ([string, string] | null)[];
}

async function downloadPdf(title: string, d: ShiftData, cash: number, filename: string) {
  const [{ default: pdfMake }, pdfFonts] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  const pm: any = pdfMake;
  const f: any = pdfFonts;
  const vfs = f?.pdfMake?.vfs ?? f?.vfs ?? f?.default?.vfs ?? f?.default?.pdfMake?.vfs ?? f?.default ?? f;
  if (typeof pm.addVirtualFileSystem === "function") pm.addVirtualFileSystem(vfs); else pm.vfs = vfs;
  pm.fonts = { Roboto: { normal: "Roboto-Regular.ttf", bold: "Roboto-Medium.ttf", italics: "Roboto-Italic.ttf", bolditalics: "Roboto-MediumItalic.ttf" } };
  const body = lines(d, cash).map((l) => l ? [{ text: l[0] }, { text: l[1], alignment: "right" }] : [{ text: " ", colSpan: 2 }, {}]);
  const doc = {
    content: [
      { text: title, fontSize: 15, bold: true, margin: [0, 0, 0, 12] },
      { table: { widths: ["*", "auto"], body }, layout: "lightHorizontalLines", fontSize: 11 },
    ],
  };
  const blob: Blob = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), 20000);
    const done = (b: Blob) => { clearTimeout(t); resolve(b); };
    const r = pm.createPdf(doc).getBlob(done);
    if (r && typeof r.then === "function") r.then(done, reject);
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.style.display = "none";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function ShiftReportPage() {
  const qc = useQueryClient();
  const { isOwner, isManager } = useAuth();
  const { locationId, locations } = useLocationCtx();
  const viewHistory = canViewShiftHistory(isOwner, isManager, locationId);
  const loc = locations.find((l) => l.id === locationId);
  const [busy, setBusy] = useState(false);
  const [cashOpen, setCashOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["shift-today", locationId],
    enabled: !!locationId,
    refetchInterval: 60_000,
    refetchOnMount: "always",
    queryFn: async () => {
      if (!locationId) throw new Error("Выберите пункт");
      const { fromIso } = moscowDayStart();
      const [shift, cash] = await Promise.all([
        computeShift(locationId, fromIso, new Date().toISOString()),
        computeCashBalance(locationId),
      ]);
      return { shift, cash: cash.balance };
    },
  });

  const { data: history, isLoading: historyLoading, error: historyError } = useQuery({
    queryKey: ["shift-reports", locationId],
    enabled: !!locationId && viewHistory,
    queryFn: async () => {
      const { data, error } = await sb.from("shift_reports").select("*").eq("location_id", locationId)
        .order("created_at", { ascending: false }).limit(60);
      if (error) throw error; return data ?? [];
    },
  });

  const { data: moves } = useQuery({
    queryKey: ["cash-moves", locationId],
    enabled: !!locationId,
    queryFn: async () => {
      const { data, error } = await sb.from("cash_movements").select("*").eq("location_id", locationId)
        .order("created_at", { ascending: false }).limit(30);
      if (error) throw error; return data ?? [];
    },
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["shift-today"] });
    qc.invalidateQueries({ queryKey: ["shift-reports"] });
    qc.invalidateQueries({ queryKey: ["cash-moves"] });
  };

  const closeShift = async () => {
    if (!locationId || !data) return;
    if (!confirm("Закрыть смену и сохранить отчёт за сегодня?")) return;
    setBusy(true);
    try {
      const { date, fromIso } = moscowDayStart();
      const shift = await computeShift(locationId, fromIso, new Date().toISOString());
      const { balance } = await computeCashBalance(locationId);
      const { error } = await sb.from("shift_reports").insert({
        location_id: locationId, report_date: date, data: shift, revenue: shift.revenue, cash_balance: balance,
      });
      if (error) throw error;
      toast.success("Смена закрыта, отчёт сохранён");
      refresh();
      await downloadPdf(`Отчёт за смену · ${loc?.name ?? ""} · ${new Date().toLocaleString("ru-RU")}`, shift, balance, `smena_${loc?.name ?? ""}_${date}.pdf`);
    } catch (e: any) {
      toast.error(e?.message ?? "Не удалось закрыть смену");
    } finally { setBusy(false); }
  };

  if (!isOwner && !isManager) return <div className="text-muted-foreground">Нет доступа</div>;
  if (!locationId) return <div className="text-muted-foreground">Выберите пункт в шапке</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Отчёт за смену</h1>
          <p className="text-muted-foreground mt-1">{loc?.name} · сегодня с 00:00 (МСК)</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" onClick={() => setCashOpen(true)}><Wallet className="h-4 w-4 mr-1" /> Касса</Button>
          <span className="text-sm text-muted-foreground flex items-center"><Lock className="h-4 w-4 mr-1" /> Смена закрывается автоматически в 23:59</span>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle>Сегодня</CardTitle></CardHeader>
        <CardContent>
          {error ? <div className="text-destructive">Не удалось получить отчёт. <Button variant="outline" onClick={refresh}>Повторить</Button></div> : isLoading || !data ? <div className="text-muted-foreground">Загрузка…</div> : (
            <div className="divide-y">
              {lines(data.shift, data.cash).map((l, i) => l ? (
                <div key={i} className={`flex justify-between py-2 ${l[0] === "Выручка" || l[0].startsWith("Остаток") ? "font-bold" : ""}`}>
                  <span>{l[0]}</span><span>{l[1]}</span>
                </div>
              ) : <div key={i} className="py-1" />)}
            </div>
          )}
        </CardContent>
      </Card>

      {viewHistory && <Card>
        <CardHeader><CardTitle>Закрытые смены</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Дата</TableHead><TableHead>Закрыта</TableHead><TableHead>Выручка</TableHead><TableHead>Касса</TableHead><TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {(history ?? []).map((r: any) => (
                <TableRow key={r.id}>
                  <TableCell>{new Date(r.report_date).toLocaleDateString("ru-RU")}</TableCell>
                  <TableCell>{fmtDateTime(r.created_at)}</TableCell>
                  <TableCell>{fmtMoney(r.revenue)}</TableCell>
                  <TableCell>{fmtMoney(r.cash_balance)}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button size="sm" variant="outline" aria-label={`Скачать отчёт за ${new Date(r.report_date).toLocaleDateString("ru-RU")}`} onClick={() => downloadPdf(`Отчёт за смену · ${loc?.name ?? ""} · ${new Date(r.created_at).toLocaleString("ru-RU")}`, r.data, Number(r.cash_balance), `smena_${loc?.name ?? ""}_${r.report_date}.pdf`).catch((e) => toast.error(e.message))}>
                      <Download className="h-4 w-4" />
                    </Button>
                    {isOwner && (
                      <Button size="icon" variant="ghost" onClick={async () => {
                        if (!confirm("Удалить отчёт?")) return;
                        const { error } = await sb.from("shift_reports").delete().eq("id", r.id);
                        if (error) return toast.error(error.message);
                        refresh();
                      }}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {historyError ? <TableRow><TableCell colSpan={5} className="text-center text-destructive py-6">Не удалось получить закрытые смены. <Button variant="outline" onClick={refresh}>Повторить</Button></TableCell></TableRow>
                : historyLoading ? <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">Загрузка закрытых смен…</TableCell></TableRow>
                : (history ?? []).length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">Пока нет закрытых смен</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>}

      <CashDialog open={cashOpen} onClose={() => setCashOpen(false)} locationId={locationId} balance={data?.cash ?? 0} moves={moves ?? []} isOwner={isOwner} onDone={refresh} />
    </div>
  );
}

const KIND_LABEL: Record<string, string> = { set: "Установлен остаток", withdrawal: "Изъято (забрал наличные)", deposit: "Внесено" };

function CashDialog({ open, onClose, locationId, balance, moves, isOwner, onDone }: {
  open: boolean; onClose: () => void; locationId: string; balance: number; moves: any[]; isOwner: boolean; onDone: () => void;
}) {
  const [kind, setKind] = useState("withdrawal");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const a = Number(amount);
    if (!(a >= 0) || amount === "") return toast.error("Укажите сумму");
    setBusy(true);
    const { error } = await sb.from("cash_movements").insert({ location_id: locationId, kind, amount: a, note: note || null });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Сохранено"); setAmount(""); setNote(""); onDone();
  };
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Касса · сейчас {fmtMoney(balance)}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-2">
            <Label>Действие</Label>
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="withdrawal">Забрал наличные</SelectItem>
                <SelectItem value="deposit">Внёс наличные</SelectItem>
                <SelectItem value="set">Установить точный остаток</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2"><Label>Сумма, ₽</Label><Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></div>
          <div className="space-y-2"><Label>Комментарий</Label><Input value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "..." : "Сохранить"}</Button>
        </form>
        <div className="mt-4 space-y-1 text-sm">
          {moves.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-2 border-b py-1">
              <span>{fmtDateTime(m.created_at)} · {KIND_LABEL[m.kind] ?? m.kind}{m.note ? ` · ${m.note}` : ""}</span>
              <span className="flex items-center gap-1 whitespace-nowrap">{fmtMoney(m.amount)}
                {isOwner && <Button size="icon" variant="ghost" className="h-6 w-6" onClick={async () => {
                  if (!confirm("Удалить запись?")) return;
                  const { error } = await sb.from("cash_movements").delete().eq("id", m.id);
                  if (error) return toast.error(error.message);
                  onDone();
                }}><Trash2 className="h-3 w-3 text-destructive" /></Button>}
              </span>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
