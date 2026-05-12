import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/lib/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/team")({ component: () => <AppShell><TeamPage /></AppShell> });

const ROLE_LABEL: Record<string, string> = { owner: "Владелец", manager: "Менеджер", repair_master: "Мастер" };

function TeamPage() {
  const { isOwner, loading } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();

  useEffect(() => { if (!loading && !isOwner) nav({ to: "/" }); }, [isOwner, loading, nav]);

  const { data: members } = useQuery({
    queryKey: ["team"],
    queryFn: async () => {
      const [{ data: profiles }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("id,full_name,created_at,master_percent"),
        supabase.from("user_roles").select("user_id,role"),
      ]);
      return (profiles ?? [])
        .map((p) => ({ ...p, roles: (roles ?? []).filter((r) => r.user_id === p.id).map((r) => r.role) }))
        .filter((m) => m.roles.length > 0);
    },
    enabled: !!isOwner,
  });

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
        <p className="text-muted-foreground mt-1">Только пользователи с назначенными ролями. Чтобы добавить сотрудника — найдите клиента в разделе «Клиенты» и назначьте ему роль.</p>
      </div>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Имя</TableHead><TableHead>Текущая роль</TableHead><TableHead>Изменить роль</TableHead></TableRow></TableHeader>
            <TableBody>
              {(members ?? []).map((m: any) => (
                <TableRow key={m.id}>
                  <TableCell className="font-medium">{m.full_name ?? m.id.slice(0, 8)}</TableCell>
                  <TableCell>
                    {m.roles.map((r: string) => <Badge key={r} className="mr-1">{ROLE_LABEL[r]}</Badge>)}
                  </TableCell>
                  <TableCell>
                    <Select onValueChange={(v) => setRole(m.id, v === "none" ? "" : v)} defaultValue={m.roles[0] ?? "none"}>
                      <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Снять роль (сделать клиентом)</SelectItem>
                        <SelectItem value="owner">Владелец</SelectItem>
                        <SelectItem value="manager">Менеджер</SelectItem>
                        <SelectItem value="repair_master">Мастер по ремонту</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                </TableRow>
              ))}
              {(members ?? []).length === 0 && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-8">Сотрудников нет</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
