import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/lib/auth";
import { RedirectOnce } from "@/components/redirect-once";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Plus, Trash2, MapPin } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { getStaffEmails } from "@/lib/staff.functions";
import { useLocationCtx } from "@/lib/location-context";

export const Route = createFileRoute("/team")({
  component: () => (
    <AppShell>
      <TeamPage />
    </AppShell>
  ),
});

const ROLE_LABEL: Record<string, string> = {
  boss: "BOSS CRM",
  owner: "Владелец точки",
  manager: "Менеджер",
  repair_master: "Мастер",
};

function TeamPage() {
  const { isOwner, isBoss, loading } = useAuth();
  const qc = useQueryClient();
  const fetchEmails = useServerFn(getStaffEmails);
  const { locations: myLocs } = useLocationCtx();

  const { data: emails = {} } = useQuery({
    queryKey: ["staff-emails"],
    queryFn: () => fetchEmails(),
    enabled: !!isOwner,
  });

  const { data: members } = useQuery({
    queryKey: ["team", isBoss, myLocs.map((l) => l.id).join(",")],
    queryFn: async () => {
      const [{ data: profiles }, { data: roles }, { data: ul }] = await Promise.all([
        supabase.from("profiles").select("id,full_name,created_at,master_percent"),
        supabase.from("user_roles").select("user_id,role"),
        supabase.from("user_locations" as any).select("user_id,location_id"),
      ]);
      const myIds = new Set(myLocs.map((l) => l.id));
      return (profiles ?? [])
        .map((p) => ({
          ...p,
          roles: (roles ?? []).filter((r) => r.user_id === p.id).map((r) => r.role),
        }))
        .filter((m) => m.roles.length > 0)
        .filter((m) => isBoss || ((ul ?? []) as any[]).some((r) => r.user_id === m.id && myIds.has(r.location_id)));
    },
    enabled: !!isOwner,
  });

  if (!loading && !isOwner) return <RedirectOnce to="/" />;

  const setRole = async (uid: string, role: string) => {
    await supabase.from("user_roles").delete().eq("user_id", uid);
    if (role) {
      const { error } = await supabase
        .from("user_roles")
        .insert({ user_id: uid, role: role as any });
      if (error) return toast.error(error.message);
    }
    qc.invalidateQueries({ queryKey: ["team"] });
    toast.success("Роль обновлена");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Сотрудники</h1>
        <p className="text-muted-foreground mt-1">
          Только пользователи с назначенными ролями. Чтобы добавить сотрудника — найдите клиента в
          разделе «Клиенты» и назначьте ему роль.
        </p>
      </div>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Имя</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Роль</TableHead>
                <TableHead>Изменить роль</TableHead>
                <TableHead>Пункты доступа</TableHead>
                <TableHead>% мастера</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(members ?? []).map((m: any) => (
                <TableRow key={m.id}>
                  <TableCell className="font-medium">{m.full_name ?? m.id.slice(0, 8)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {(emails as Record<string, string>)[m.id] ?? "—"}
                  </TableCell>
                  <TableCell>
                    {m.roles.map((r: string) => (
                      <Badge key={r} className="mr-1">
                        {ROLE_LABEL[r]}
                      </Badge>
                    ))}
                  </TableCell>
                  <TableCell>
                    {!isBoss && (m.roles.includes("owner") || m.roles.includes("boss")) ? <span className="text-sm text-muted-foreground">—</span> : <Select
                      onValueChange={(v) => setRole(m.id, v === "none" ? "" : v)}
                      defaultValue={m.roles[0] ?? "none"}
                    >
                      <SelectTrigger className="w-48">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Снять роль (сделать клиентом)</SelectItem>
                        {isBoss && <SelectItem value="boss">BOSS CRM</SelectItem>}
                {isBoss && <SelectItem value="owner">Владелец точки</SelectItem>}
                        <SelectItem value="manager">Менеджер</SelectItem>
                        <SelectItem value="repair_master">Мастер по ремонту</SelectItem>
                      </SelectContent>
                    </Select>}
                  </TableCell>
                  <TableCell>
                    {m.roles.includes("boss") ? (
                      <span className="text-muted-foreground text-sm">Все пункты</span>
                    ) : (
                      <UserLocationsEditor uid={m.id} />
                    )}
                  </TableCell>
                  <TableCell>
                    {m.roles.includes("repair_master") ? (
                      <PercentEditor
                        uid={m.id}
                        initial={Number(m.master_percent ?? 0)}
                        onSaved={() => qc.invalidateQueries({ queryKey: ["team"] })}
                      />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {(members ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    Сотрудников нет
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {isBoss && <CitiesAndLocationsManager />}
    </div>
  );
}

function PercentEditor({
  uid,
  initial,
  onSaved,
}: {
  uid: string;
  initial: number;
  onSaved: () => void;
}) {
  const [v, setV] = useState(String(initial));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ master_percent: Number(v) || 0 })
      .eq("id", uid);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Сохранено");
    onSaved();
  };
  return (
    <div className="flex items-center gap-2">
      <Input
        type="number"
        min="0"
        max="100"
        value={v}
        onChange={(e) => setV(e.target.value)}
        className="w-20"
      />
      <span className="text-muted-foreground">%</span>
      <Button size="sm" variant="outline" onClick={save} disabled={busy || Number(v) === initial}>
        Сохранить
      </Button>
    </div>
  );
}

function UserLocationsEditor({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const { isBoss } = useAuth();
  const { locations: myLocs } = useLocationCtx();
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("locations" as any)
        .select("*")
        .order("name");
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const { data: cities = [] } = useQuery({
    queryKey: ["cities"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cities" as any)
        .select("*")
        .order("name");
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const { data: assigned = [] } = useQuery({
    queryKey: ["user-locations", uid],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_locations" as any)
        .select("location_id")
        .eq("user_id", uid);
      if (error) throw error;
      return ((data ?? []) as any[]).map((r: any) => r.location_id as string);
    },
  });

  const toggle = async (locId: string, on: boolean) => {
    if (on) {
      const { error } = await supabase
        .from("user_locations" as any)
        .insert({ user_id: uid, location_id: locId });
      if (error) return toast.error(error.message);
    } else {
      const { error } = await supabase
        .from("user_locations" as any)
        .delete()
        .eq("user_id", uid)
        .eq("location_id", locId);
      if (error) return toast.error(error.message);
    }
    qc.invalidateQueries({ queryKey: ["user-locations", uid] });
  };

  if (locations.length === 0)
    return <span className="text-xs text-muted-foreground">Нет пунктов</span>;

  return (
    <div className="space-y-1 max-h-40 overflow-y-auto">
      {locations.filter((l: any) => isBoss || myLocs.some((m) => m.id === l.id)).map((l: any) => {
        const city = cities.find((c: any) => c.id === l.city_id);
        const on = assigned.includes(l.id);
        return (
          <label key={l.id} className="flex items-center gap-2 text-xs cursor-pointer">
            <Checkbox checked={on} onCheckedChange={(v) => toggle(l.id, !!v)} />
            <span>
              {city?.name} · {l.name}
            </span>
          </label>
        );
      })}
    </div>
  );
}

function CitiesAndLocationsManager() {
  const qc = useQueryClient();
  const { data: cities = [] } = useQuery({
    queryKey: ["cities"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cities" as any)
        .select("*")
        .order("name");
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("locations" as any)
        .select("*")
        .order("name");
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const [newCity, setNewCity] = useState("");
  const [locDialog, setLocDialog] = useState<{ cityId: string; cityName: string } | null>(null);
  const [locName, setLocName] = useState("");
  const [locAddr, setLocAddr] = useState("");

  const addCity = async () => {
    if (!newCity.trim()) return;
    const { error } = await supabase.from("cities" as any).insert({ name: newCity.trim() });
    if (error) return toast.error(error.message);
    setNewCity("");
    toast.success("Город добавлен");
    qc.invalidateQueries({ queryKey: ["cities"] });
  };
  const removeCity = async (id: string) => {
    if (!confirm("Удалить город со всеми пунктами?")) return;
    const { error } = await supabase
      .from("cities" as any)
      .delete()
      .eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["cities"] });
    qc.invalidateQueries({ queryKey: ["locations"] });
  };
  const addLoc = async () => {
    if (!locDialog || !locName.trim()) return;
    const { error } = await supabase.from("locations" as any).insert({
      city_id: locDialog.cityId,
      name: locName.trim(),
      address: locAddr.trim() || null,
    });
    if (error) return toast.error(error.message);
    setLocName("");
    setLocAddr("");
    setLocDialog(null);
    toast.success("Пункт добавлен");
    qc.invalidateQueries({ queryKey: ["locations"] });
  };
  const removeLoc = async (id: string) => {
    if (!confirm("Удалить пункт?")) return;
    const { error } = await supabase
      .from("locations" as any)
      .delete()
      .eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["locations"] });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MapPin className="h-5 w-5" /> Города и пункты выдачи
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2">
          <Input
            placeholder="Новый город"
            value={newCity}
            onChange={(e) => setNewCity(e.target.value)}
            className="max-w-xs"
          />
          <Button onClick={addCity}>
            <Plus className="h-4 w-4 mr-1" /> Город
          </Button>
        </div>
        <div className="space-y-3">
          {cities.map((c: any) => {
            const cityLocs = locations.filter((l: any) => l.city_id === c.id);
            return (
              <div key={c.id} className="border rounded-md p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="font-semibold">{c.name}</div>
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setLocDialog({ cityId: c.id, cityName: c.name });
                      }}
                    >
                      <Plus className="h-3 w-3 mr-1" /> Пункт
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => removeCity(c.id)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
                {cityLocs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Пунктов нет</p>
                ) : (
                  <ul className="space-y-1">
                    {cityLocs.map((l: any) => (
                      <li key={l.id} className="flex items-center justify-between text-sm">
                        <span>
                          {l.name}{" "}
                          {l.address && (
                            <span className="text-muted-foreground">· {l.address}</span>
                          )}
                        </span>
                        <Button size="icon" variant="ghost" onClick={() => removeLoc(l.id)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {cities.length === 0 && (
            <p className="text-muted-foreground text-sm">Городов нет — добавьте первый</p>
          )}
        </div>

        <Dialog open={!!locDialog} onOpenChange={(v) => !v && setLocDialog(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Новый пункт в «{locDialog?.cityName}»</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <Input
                placeholder="Название (Сокольники)"
                value={locName}
                onChange={(e) => setLocName(e.target.value)}
              />
              <Input
                placeholder="Адрес (необязательно)"
                value={locAddr}
                onChange={(e) => setLocAddr(e.target.value)}
              />
              <Button onClick={addLoc} className="w-full">
                Добавить пункт
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
