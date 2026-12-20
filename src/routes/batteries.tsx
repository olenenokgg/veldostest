import { createFileRoute } from "@tanstack/react-router";
import { matchesBatteryFilter } from "@/lib/battery-filter";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BatteryCharging, Plus, Trash2, Tag, Search, X } from "lucide-react";
import { toast } from "sonner";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/batteries")({
  validateSearch: (search: Record<string, unknown>): { q?: string; status?: string; type?: string } => ({
    ...(typeof search["q"] === "string" ? { q: search["q"] } : {}),
    ...(typeof search["status"] === "string" ? { status: search["status"] } : {}),
    ...(typeof search["type"] === "string" ? { type: search["type"] } : {}),
  }),
  head: () => ({ meta: [
    { title: "Аккумуляторы — Veldos" },
    { name: "description", content: "Номерной учёт аккумуляторов Veldos: поиск по номеру, статусу и типу." },
    { property: "og:title", content: "Аккумуляторы — Veldos" },
    { property: "og:description", content: "Номерной учёт аккумуляторов Veldos: поиск по номеру, статусу и типу." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppShell><BatteriesPage /></AppShell>,
});

const STATUS_LABEL: Record<string, string> = {
  available: "Свободен",
  rented: "Выдан",
  maintenance: "В ремонте",
  retired: "Списан",
};

function BatteriesPage() {
  const qc = useQueryClient();
  const { locationId, locations, cityId } = useLocationCtx();
  const [open, setOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const params = Route.useSearch();
  const navigate = Route.useNavigate();
  const search = params.q ?? "";
  const status = params.status && STATUS_LABEL[params.status] ? params.status : "all";
  const type = params.type ?? "all";
  const setSearch = (q: string) => navigate({ search: (prev) => ({ ...prev, q: q || undefined }), replace: true });

  const cityLocationIds = (locations ?? []).filter((l) => !cityId || l.city_id === cityId).map((l) => l.id);

  const { data: items } = useQuery({
    queryKey: ["batteries", locationId ?? cityId],
    queryFn: async () => {
      let q = (supabase as any).from("batteries").select("*").order("number");
      if (locationId) q = q.eq("location_id", locationId);
      else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
      else return [];
      return (await q).data ?? [];
    },
  });

  const { data: types } = useQuery({
    queryKey: ["battery-types"],
    queryFn: async () => (await supabase.from("battery_types").select("id,name").order("name")).data ?? [],
  });

  const remove = async (id: string) => {
    if (!confirm("Удалить аккумулятор?")) return;
    const { error } = await (supabase as any).from("batteries").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["batteries"] });
    toast.success("Удалено");
  };

  const setStatus = async (id: string, status: string) => {
    const { error } = await (supabase as any).from("batteries").update({ status }).eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["batteries"] });
  };

  const saveNotes = async (id: string, notes: string) => {
    const { error } = await (supabase as any).from("batteries").update({ notes: notes || null }).eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["batteries"] });
    toast.success("Заметка сохранена");
  };

  const nextSuggestedNumber = () => {
    const max = (items ?? []).reduce((m: number, b: any) => {
      const n = parseInt(String(b.number).replace(/\D/g, ""), 10);
      return isFinite(n) && n > m ? n : m;
    }, 0);
    return `N${max + 1}`;
  };

  const typeNames = Array.from(new Set<string>([
    ...(types ?? []).map((t) => t.name),
    ...(items ?? []).map((b: any) => b.type).filter(Boolean),
  ])).sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
  const filteredItems = (items ?? []).filter((b: any) => matchesBatteryFilter(b, search, status, type));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2"><BatteryCharging className="h-7 w-7" /> Аккумуляторы</h1>
          <p className="text-muted-foreground mt-1">Номерной учёт АКБ (N1, N2, …). Привязка к арендам по номерам.</p>
        </div>
        <div className="flex items-center gap-2">
          <Dialog open={typeOpen} onOpenChange={setTypeOpen}>
            <DialogTrigger asChild>
              <Button variant="outline"><Tag className="h-4 w-4 mr-1" /> Типы АКБ</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Типы АКБ</DialogTitle></DialogHeader>
              <BatteryTypesManager onDone={() => qc.invalidateQueries({ queryKey: ["battery-types"] })} />
            </DialogContent>
          </Dialog>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-1" /> Добавить АКБ</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Новый аккумулятор</DialogTitle></DialogHeader>
              <NewBatteryForm
                suggestedNumber={nextSuggestedNumber()}
                locationId={locationId}
                types={types ?? []}
                onDone={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["batteries"] }); }}
              />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
      <div className="relative w-full sm:max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск по номеру, типу, заметкам…" className="pl-9" />
        {search && (
          <button aria-label="Очистить поиск" onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <Select value={status} onValueChange={(value) => navigate({ search: (prev) => ({ ...prev, status: value === "all" ? undefined : value }) })}>
        <SelectTrigger aria-label="Фильтр по статусу" className="w-[180px]"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Все статусы</SelectItem>
          {Object.entries(STATUS_LABEL).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={type} onValueChange={(value) => navigate({ search: (prev) => ({ ...prev, type: value === "all" ? undefined : value }) })}>
        <SelectTrigger aria-label="Фильтр по типу АКБ" className="w-[180px]"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Все типы АКБ</SelectItem>
          {typeNames.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
        </SelectContent>
      </Select>
      {(search || status !== "all" || type !== "all") && <Button variant="outline" onClick={() => navigate({ search: {} })}>Сбросить фильтры</Button>}
      <span className="text-sm text-muted-foreground">Найдено: {filteredItems.length}</span>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>№</TableHead>
                <TableHead>Тип</TableHead>
                <TableHead>Статус</TableHead>
                <TableHead>Заметки</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredItems.map((b: any) => (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">№{b.number}</TableCell>
                  <TableCell>{b.type}</TableCell>
                  <TableCell>
                    <Select value={b.status} onValueChange={(v) => setStatus(b.id, v)}>
                      <SelectTrigger className="h-8 w-[140px]"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(STATUS_LABEL).map(([k, l]) => (
                          <SelectItem key={k} value={k}>{l}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell className="text-sm">
                    <Input
                      key={b.id + (b.notes ?? "")}
                      defaultValue={b.notes ?? ""}
                      placeholder="Добавить заметку…"
                      className="h-8 min-w-[180px]"
                      onBlur={(e) => { const v = e.target.value.trim(); if (v !== (b.notes ?? "")) saveNotes(b.id, v); }}
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Badge variant={b.status === "available" ? "secondary" : "outline"} className="mr-2">
                      {STATUS_LABEL[b.status] ?? b.status}
                    </Badge>
                    <Button size="icon" variant="ghost" onClick={() => remove(b.id)} disabled={b.status === "rented"} title={b.status === "rented" ? "Сначала верните АКБ" : "Удалить"}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {filteredItems.length === 0 && (
                <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">{(items ?? []).length === 0 ? "Аккумуляторов пока нет" : "По выбранным фильтрам аккумуляторы не найдены"}</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function NewBatteryForm({ suggestedNumber, types, locationId, onDone }: { suggestedNumber: string; types: any[]; locationId: string | null; onDone: () => void }) {
  const [number, setNumber] = useState(suggestedNumber);
  const [type, setType] = useState<string>(types[0]?.name ?? "60V21Ah");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await (supabase as any).from("batteries").insert({
      number: number.trim(),
      type: type.trim() || "60V21Ah",
      notes: notes || null,
      location_id: locationId,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Аккумулятор добавлен");
    onDone();
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-2">
        <Label>Номер</Label>
        <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="N1, N2…" required />
      </div>
      <div className="space-y-2">
        <Label>Тип</Label>
        <Select value={type} onValueChange={setType}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {types.map((t) => <SelectItem key={t.id} value={t.name}>{t.name}</SelectItem>)}
            {!types.some((t) => t.name === type) && type && <SelectItem value={type}>{type}</SelectItem>}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label>Заметки</Label>
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="опционально" />
      </div>
      <Button type="submit" disabled={busy || !number.trim()} className="w-full">{busy ? "…" : "Добавить"}</Button>
    </form>
  );
}

function BatteryTypesManager({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: types } = useQuery({
    queryKey: ["battery-types"],
    queryFn: async () => (await supabase.from("battery_types").select("id,name").order("name")).data ?? [],
  });

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    const { error } = await (supabase as any).from("battery_types").insert({ name: trimmed });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Тип АКБ добавлен");
    setName("");
    qc.invalidateQueries({ queryKey: ["battery-types"] });
    onDone();
  };

  const removeType = async (id: string, typeName: string) => {
    if (!confirm(`Удалить тип «${typeName}»?`)) return;
    const { error } = await (supabase as any).from("battery_types").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["battery-types"] });
    onDone();
    toast.success("Тип удалён");
  };

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="space-y-3">
        <div className="space-y-2">
          <Label>Название типа</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="например, 60V30Ah" required />
        </div>
        <Button type="submit" disabled={busy || !name.trim()} className="w-full">{busy ? "…" : "Добавить"}</Button>
      </form>
      <div className="border-t pt-3 space-y-2">
        <Label>Существующие типы</Label>
        {(types ?? []).length === 0 && <p className="text-sm text-muted-foreground">Типов пока нет</p>}
        <div className="space-y-1">
          {(types ?? []).map((t: any) => (
            <div key={t.id} className="flex items-center justify-between rounded-md border px-3 py-2">
              <span className="text-sm">{t.name}</span>
              <Button size="icon" variant="ghost" onClick={() => removeType(t.id, t.name)}>
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
