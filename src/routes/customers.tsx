import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/lib/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, ExternalLink } from "lucide-react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/customers")({ component: () => <AppShell><CustomersPage /></AppShell> });

function CustomersPage() {
  const [q, setQ] = useState("");
  const { isOwner } = useAuth();
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ["clients"],
    queryFn: async () => {
      const [{ data: profiles }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("id,full_name,balance,created_at").order("created_at", { ascending: false }),
        supabase.from("user_roles").select("user_id,role"),
      ]);
      const roleMap = new Map<string, string[]>();
      (roles ?? []).forEach((r) => {
        roleMap.set(r.user_id, [...(roleMap.get(r.user_id) ?? []), r.role]);
      });
      return (profiles ?? []).map((p) => ({ ...p, roles: roleMap.get(p.id) ?? [] }));
    },
  });

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return data ?? [];
    return (data ?? []).filter((c: any) =>
      (c.full_name ?? "").toLowerCase().includes(s) || c.id.toLowerCase().includes(s));
  }, [data, q]);

  const setRole = async (uid: string, role: string) => {
    await supabase.from("user_roles").delete().eq("user_id", uid);
    if (role) {
      const { error } = await supabase.from("user_roles").insert({ user_id: uid, role: role as any });
      if (error) return toast.error(error.message);
    }
    qc.invalidateQueries({ queryKey: ["clients"] });
    qc.invalidateQueries({ queryKey: ["team"] });
    toast.success("Роль обновлена");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Клиенты</h1>
        <p className="text-muted-foreground mt-1">Все зарегистрированные пользователи сервиса. Владелец может назначить роль и сделать пользователя сотрудником.</p>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по имени или ID…" className="pl-9" />
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Имя</TableHead><TableHead>Баланс</TableHead><TableHead>Зарегистрирован</TableHead>
              {isOwner && <TableHead>Роль</TableHead>}
              <TableHead></TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {filtered.map((c: any) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.full_name ?? <span className="text-muted-foreground">Без имени</span>}</TableCell>
                  <TableCell>{fmtMoney(Number(c.balance ?? 0))}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{fmtDate(c.created_at)}</TableCell>
                  {isOwner && (
                    <TableCell>
                      <Select onValueChange={(v) => setRole(c.id, v === "none" ? "" : v)} defaultValue={c.roles[0] ?? "none"}>
                        <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Клиент</SelectItem>
                          <SelectItem value="owner">Владелец</SelectItem>
                          <SelectItem value="manager">Менеджер</SelectItem>
                          <SelectItem value="repair_master">Мастер по ремонту</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                  )}
                  <TableCell className="text-right">
                    <Button asChild size="sm" variant="outline">
                      <Link to="/users/$userId" params={{ userId: c.id }}>
                        <ExternalLink className="h-3.5 w-3.5 mr-1" /> Профиль
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && <TableRow><TableCell colSpan={isOwner ? 5 : 4} className="text-center text-muted-foreground py-8">Клиентов не найдено</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
