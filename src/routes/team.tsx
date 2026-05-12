import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/lib/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { fmtMoney } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/team")({ component: () => <AppShell><TeamPage /></AppShell> });

const ROLE_LABEL: Record<string, string> = { owner: "Владелец", manager: "Менеджер", repair_master: "Мастер", client: "Клиент" };

function TeamPage() {
  const { isOwner, loading } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();

  useEffect(() => { if (!loading && !isOwner) nav({ to: "/" }); }, [isOwner, loading, nav]);

  const { data: members } = useQuery({
    queryKey: ["team"],
    queryFn: async () => {
      const [{ data: profiles }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("id,full_name,created_at,balance"),
        supabase.from("user_roles").select("user_id,role"),
      ]);
      return (profiles ?? []).map((p) => ({
        ...p, roles: (roles ?? []).filter((r) => r.user_id === p.id).map((r) => r.role),
      }));
    },
    enabled: !!isOwner,
  });

  const setBalance = async (uid: string, value: string) => {
    const num = Number(value);
    if (Number.isNaN(num)) return toast.error("Некорректная сумма");
    const { error } = await supabase.from("profiles").update({ balance: num }).eq("id", uid);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["team"] });
    toast.success("Баланс обновлён");
  };

  const setRole = async (uid: string, role: string) => {
    await supabase.from("user_roles").delete().eq("user_id", uid);
    if (role) {
      const { error } = await supabase.from("user_roles").insert({ user_id: uid, role: role as any });
      if (error) return toast.error(error.message);
    }
    qc.invalidateQueries({ queryKey: ["team"] });
    toast.success("Роль обновлена");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Сотрудники</h1>
        <p className="text-muted-foreground mt-1">Управление ролями. Новые сотрудники сначала регистрируются, затем им назначается роль.</p>
      </div>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Имя</TableHead><TableHead>Текущая роль</TableHead><TableHead>Баланс</TableHead><TableHead>Изменить роль</TableHead></TableRow></TableHeader>
            <TableBody>
              {(members ?? []).map((m: any) => (
                <TableRow key={m.id}>
                  <TableCell className="font-medium">{m.full_name ?? m.id.slice(0, 8)}</TableCell>
                  <TableCell>
                    {m.roles.length === 0 ? <Badge variant="outline">Клиент</Badge>
                      : m.roles.map((r: string) => <Badge key={r} className="mr-1">{ROLE_LABEL[r]}</Badge>)}
                  </TableCell>
                  <TableCell>
                    <BalanceEditor value={Number(m.balance ?? 0)} onSave={(v) => setBalance(m.id, v)} />
                  </TableCell>
                  <TableCell>
                    <Select onValueChange={(v) => setRole(m.id, v === "none" ? "" : v)} defaultValue={m.roles[0] ?? "none"}>
                      <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Клиент</SelectItem>
                        <SelectItem value="owner">Владелец</SelectItem>
                        <SelectItem value="manager">Менеджер</SelectItem>
                        <SelectItem value="repair_master">Мастер по ремонту</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function BalanceEditor({ value, onSave }: { value: number; onSave: (v: string) => void }) {
  const [val, setVal] = useState(String(value));
  return (
    <div className="flex items-center gap-2">
      <Input type="number" value={val} onChange={(e) => setVal(e.target.value)} className="w-28" />
      <Button size="sm" variant="outline" onClick={() => onSave(val)}>{fmtMoney(Number(val) || 0)}</Button>
    </div>
  );
}
