import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { addDays, format, parseISO } from "date-fns";
import { ru } from "date-fns/locale";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { useAuth } from "@/lib/auth";
import { useLocationCtx } from "@/lib/location-context";
import { canEditSchedule, canViewSchedule, scheduleWeek } from "@/lib/work-schedule";
import type { Tables } from "@/integrations/supabase/types";

export const Route = createFileRoute("/schedule")({
  head: () => ({ meta: [
    { title: "График работы сотрудников — Veldos" },
    { name: "description", content: "Рабочие смены сотрудников Veldos по датам и точкам." },
    { property: "og:title", content: "График работы сотрудников — Veldos" },
    { property: "og:description", content: "Рабочие смены сотрудников Veldos по датам и точкам." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppShell><SchedulePage /></AppShell>,
});

type Shift = Tables<"employee_shifts">;
type Draft = { id?: string; employee_id: string; shift_date: string; start_time: string; end_time: string; note: string; absent: boolean };
const roleNames: Record<string, string> = { owner: "Владелец", boss: "Босс CRM", manager: "Менеджер", repair_master: "Мастер" };
const moscowToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

function SchedulePage() {
  const { roles, user } = useAuth();
  const { locationId, locations } = useLocationCtx();
  const qc = useQueryClient();
  const [date, setDate] = useState(moscowToday);
  const [onlyMe, setOnlyMe] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const editable = canEditSchedule(roles);
  const allowed = canViewSchedule(roles);
  const days = scheduleWeek(date);
  const first = days[0] ?? date;
  const last = days[6] ?? date;
  const query = useQuery({
    queryKey: ["employee-schedule", user?.id, locationId, first],
    enabled: !!user && !!locationId && allowed,
    refetchInterval: 60_000,
    queryFn: async () => {
      if (!locationId) return { staff: [], shifts: [] };
      const [staff, shifts] = await Promise.all([
        supabase.rpc("get_schedule_staff", { _location_id: locationId }),
        supabase.from("employee_shifts").select("*").eq("location_id", locationId).gte("shift_date", first).lte("shift_date", last).order("start_time"),
      ]);
      if (staff.error) throw staff.error;
      if (shifts.error) throw shifts.error;
      return { staff: staff.data ?? [], shifts: shifts.data ?? [] };
    },
  });
  const staff = query.data?.staff ?? [];
  const shifts = query.data?.shifts ?? [];
  const shownStaff = staff.filter(s => !onlyMe || s.id === user?.id);
  const locationName = locations.find(l => l.id === locationId)?.name;
  const newShift = (employee_id = "", shift_date = date) => setDraft({ employee_id, shift_date, start_time: "10:00", end_time: "20:00", note: "", absent: false });
  const editShift = (shift: Shift) => setDraft({ id: shift.id, employee_id: shift.employee_id, shift_date: shift.shift_date, start_time: shift.start_time.slice(0, 5), end_time: shift.end_time.slice(0, 5), note: shift.note, absent: !!(shift as any).absent });

  async function saveShift(event: React.FormEvent) {
    event.preventDefault();
    if (!draft || !locationId || !user || !editable) return;
    if (!draft.employee_id || !draft.shift_date || (!draft.absent && draft.end_time <= draft.start_time)) {
      toast.error("Выберите сотрудника и укажите время окончания позже начала."); return;
    }
    setSaving(true);
    try {
      const values = { location_id: locationId, employee_id: draft.employee_id, shift_date: draft.shift_date, start_time: draft.absent ? "10:00" : draft.start_time, end_time: draft.absent ? "20:00" : draft.end_time, note: draft.note.trim(), absent: draft.absent };
      const result = draft.id
        ? await supabase.from("employee_shifts").update(values).eq("id", draft.id).select("id").single()
        : await supabase.from("employee_shifts").insert({ ...values, created_by: user.id }).select("id").single();
      if (result.error) {
        if (result.error.code === "23505") throw new Error("У сотрудника уже есть смена на эту дату в этой точке.");
        throw result.error;
      }
      setDate(draft.shift_date);
      setDraft(null);
      await qc.invalidateQueries({ queryKey: ["employee-schedule"] });
      toast.success("Смена сохранена");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Не удалось сохранить смену. Проверьте доступ к точке."); }
    finally { setSaving(false); }
  }
  async function deleteShift() {
    if (!draft?.id || !editable) return;
    setSaving(true);
    try {
      const { error } = await supabase.from("employee_shifts").delete().eq("id", draft.id).select("id").single();
      if (error) throw error;
      setDraft(null); setDeleteConfirm(false);
      await qc.invalidateQueries({ queryKey: ["employee-schedule"] });
      toast.success("Смена удалена");
    } catch { toast.error("Не удалось удалить смену. Проверьте доступ к точке."); }
    finally { setSaving(false); }
  }

  if (!allowed) return <p className="text-muted-foreground">Нет доступа</p>;
  return <div className="min-w-0 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold flex items-center gap-2"><CalendarDays className="size-6" />График работы</h1><p className="text-sm text-muted-foreground mt-1">{locationName}</p></div>
      {editable && <Button disabled={!locationId || query.isPending || !!query.error} onClick={() => newShift()}><Plus />Добавить смену</Button>}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="icon" aria-label="Предыдущая неделя" title="Предыдущая неделя" onClick={() => setDate(format(addDays(parseISO(date), -7), "yyyy-MM-dd"))}><ChevronLeft /></Button>
      <Input aria-label="Дата графика" type="date" value={date} onChange={e => { if (e.target.value) setDate(e.target.value); }} className="w-40" />
      <Button variant="outline" size="icon" aria-label="Следующая неделя" title="Следующая неделя" onClick={() => setDate(format(addDays(parseISO(date), 7), "yyyy-MM-dd"))}><ChevronRight /></Button>
      <Button variant="outline" onClick={() => setDate(moscowToday())}>Сегодня</Button>
      <Button variant="ghost" size="icon" aria-label="Обновить график" title="Обновить график" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className={query.isFetching ? "animate-spin motion-reduce:animate-none" : ""} /></Button>
      <label className="flex items-center gap-2 text-sm sm:ml-auto"><Checkbox checked={onlyMe} onCheckedChange={value => setOnlyMe(value === true)} />Только мои смены</label>
    </div>
    <h2 className="text-base font-medium">{format(parseISO(first), "d MMMM", { locale: ru })} — {format(parseISO(last), "d MMMM yyyy", { locale: ru })}</h2>
    {query.isPending ? <p className="text-muted-foreground">Загрузка графика…</p> : query.error ? <div className="text-destructive" role="alert">Не удалось загрузить график. <Button variant="outline" onClick={() => void query.refetch()}>Повторить</Button></div> : !locationId ? <p className="text-muted-foreground">Выберите точку.</p> : shownStaff.length === 0 ? <p className="text-muted-foreground">Нет сотрудников, назначенных на эту точку.</p> : <>
      <div className="hidden md:block max-w-full overflow-x-auto border border-border rounded-md">
        <table className="w-full min-w-[980px] table-fixed text-sm">
          <thead className="bg-muted"><tr><th className="w-48 p-3 text-left font-medium">Сотрудник</th>{days.map(day => <th key={day} className={`p-3 text-left font-medium ${day === moscowToday() ? "bg-accent" : ""}`}><span className="block capitalize">{format(parseISO(day), "EEEEEE", { locale: ru })}</span><span className="font-normal text-muted-foreground">{format(parseISO(day), "dd.MM")}</span></th>)}</tr></thead>
          <tbody>{shownStaff.map(member => <tr key={member.id} className="border-t border-border"><th className="p-3 text-left font-medium align-top break-words">{member.full_name}{member.id === user?.id && <span className="ml-1 text-primary">(вы)</span>}<span className="block text-xs font-normal text-muted-foreground mt-1">{member.role_label.split(", ").map(r => roleNames[r] ?? r).join(", ")}</span></th>{days.map(day => {
            const shift = shifts.find(s => s.employee_id === member.id && s.shift_date === day);
            return <td key={day} className={`p-2 align-top ${day === moscowToday() ? "bg-accent/30" : ""}`}>{shift ? <Button variant="ghost" className="h-auto w-full flex-col items-start whitespace-normal px-2 py-3 text-left" onClick={() => editShift(shift)}><span className="tabular-nums text-xs">{(shift as any).absent ? <span className="text-destructive font-bold text-base">−</span> : <>{shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)}</>}</span>{shift.note && <span className="text-xs font-normal text-muted-foreground break-words w-full">{shift.note}</span>}</Button> : editable ? <Button variant="ghost" size="icon" aria-label={`Добавить смену: ${member.full_name}, ${day}`} title="Добавить смену" onClick={() => newShift(member.id, day)}><Plus className="text-muted-foreground" /></Button> : <span className="block p-2 text-muted-foreground">—</span>}</td>;
          })}</tr>)}</tbody>
        </table>
      </div>
      <div className="md:hidden space-y-5">{days.map(day => <section key={day} className="space-y-2"><h3 className={`text-sm font-medium border-b border-border pb-2 capitalize ${day === moscowToday() ? "text-primary" : ""}`}>{format(parseISO(day), "EEEE, d MMMM", { locale: ru })}</h3>{shownStaff.map(member => {
        const shift = shifts.find(s => s.employee_id === member.id && s.shift_date === day);
        return <div key={member.id} className="flex items-start justify-between gap-3 py-1"><span className="text-sm min-w-0 break-words">{member.full_name}{member.id === user?.id ? " (вы)" : ""}</span>{shift ? <Button variant="ghost" className="h-auto max-w-[55%] flex-col items-end whitespace-normal px-2 py-1 text-right" onClick={() => editShift(shift)}><span className="text-xs tabular-nums">{(shift as any).absent ? <span className="text-destructive font-bold text-base">−</span> : <>{shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)}</>}</span>{shift.note && <span className="text-xs font-normal text-muted-foreground break-words w-full">{shift.note}</span>}</Button> : editable ? <Button variant="ghost" size="icon" aria-label={`Добавить смену: ${member.full_name}, ${day}`} onClick={() => newShift(member.id, day)}><Plus /></Button> : <span className="text-muted-foreground">—</span>}</div>;
      })}</section>)}</div>
    </>}
    <Dialog open={!!draft} onOpenChange={open => { if (!open && !saving) setDraft(null); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{editable ? draft?.id ? "Изменить смену" : "Новая смена" : "Рабочая смена"}</DialogTitle><DialogDescription>{locationName}</DialogDescription></DialogHeader>
        {draft && <form onSubmit={saveShift} className="space-y-4">
          <div className="space-y-2"><Label>Сотрудник</Label><Select value={draft.employee_id} disabled={!editable || saving} onValueChange={employee_id => setDraft({ ...draft, employee_id })}><SelectTrigger aria-label="Сотрудник"><SelectValue placeholder="Выберите сотрудника" /></SelectTrigger><SelectContent>{staff.map(s => <SelectItem key={s.id} value={s.id}>{s.full_name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label htmlFor="shift-date">Дата</Label><Input id="shift-date" type="date" required disabled={!editable || saving} value={draft.shift_date} onChange={e => setDraft({ ...draft, shift_date: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!editable || saving} checked={draft.absent} onChange={e => setDraft({ ...draft, absent: e.target.checked })} />Не работал (поставить «−»)</label>
          {!draft.absent && <div className="grid grid-cols-2 gap-3"><div className="space-y-2"><Label htmlFor="shift-start">Начало</Label><Input id="shift-start" type="time" required disabled={!editable || saving} value={draft.start_time} onChange={e => setDraft({ ...draft, start_time: e.target.value })} /></div><div className="space-y-2"><Label htmlFor="shift-end">Окончание</Label><Input id="shift-end" type="time" required disabled={!editable || saving} value={draft.end_time} onChange={e => setDraft({ ...draft, end_time: e.target.value })} /></div></div>}
          <div className="space-y-2"><Label htmlFor="shift-note">Заметка</Label><Textarea id="shift-note" disabled={!editable || saving} value={draft.note} onChange={e => setDraft({ ...draft, note: e.target.value })} /></div>
          {editable && <div className="flex justify-between gap-2">{draft.id ? <Button type="button" variant="outline" disabled={saving} onClick={() => setDeleteConfirm(true)}><Trash2 />Удалить</Button> : <span />}<Button type="submit" disabled={saving || !draft.employee_id}>{saving ? "Сохранение…" : "Сохранить"}</Button></div>}
        </form>}
      </DialogContent>
    </Dialog>
    <AlertDialog open={deleteConfirm} onOpenChange={setDeleteConfirm}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Удалить смену?</AlertDialogTitle><AlertDialogDescription>Смена {draft?.shift_date} будет удалена из графика сотрудника.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={saving}>Оставить</AlertDialogCancel><AlertDialogAction disabled={saving} onClick={event => { event.preventDefault(); void deleteShift(); }}>Удалить</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}