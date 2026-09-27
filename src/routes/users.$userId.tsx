import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { RedirectOnce } from "@/components/redirect-once";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ArrowLeft, Wallet, History, User as UserIcon, Save, ShieldCheck } from "lucide-react";
import { fmtMoney } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/users/$userId")({
  component: () => (
    <AppShell>
      <UserProfilePage />
    </AppShell>
  ),
});

const ROLE_LABEL: Record<string, string> = {
  boss: "BOSS CRM",
  owner: "Владелец точки",
  manager: "Менеджер",
  repair_master: "Мастер",
};
const ENTITY_LABEL: Record<string, string> = {
  bikes: "Велосипед",
  bookings: "Бронирование",
  rentals: "Аренда",
  repairs: "Ремонт",
  products: "Товар",
  customers: "Клиент",
  user_roles: "Роль",
};
const ACTION_LABEL: Record<string, string> = {
  INSERT: "Создание",
  UPDATE: "Изменение",
  DELETE: "Удаление",
};

function UserProfilePage() {
  const { userId } = Route.useParams();
  const { isOwner, isBoss, loading } = useAuth();
  const qc = useQueryClient();
  const [balance, setBalanceInput] = useState("");

  const { data: profile } = useQuery({
    queryKey: ["user-profile", userId],
    enabled: !!isOwner,
    queryFn: async () => {
      const [{ data: prof }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId),
      ]);
      return { ...(prof ?? {}), roles: (roles ?? []).map((r) => r.role) };
    },
  });

  const { data: logs } = useQuery({
    queryKey: ["user-audit", userId],
    enabled: !!isOwner,
    queryFn: async () => {
      const { data } = await supabase
        .from("audit_logs")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(200);
      return data ?? [];
    },
  });

  useEffect(() => {
    if (profile) setBalanceInput(String(profile.balance ?? 0));
  }, [profile?.id]);

  if (!loading && !isOwner) return <RedirectOnce to="/" />;

  const saveBalance = async () => {
    const num = Number(balance);
    if (Number.isNaN(num)) return toast.error("Некорректная сумма");
    const { error } = await supabase.from("profiles").update({ balance: num }).eq("id", userId);
    if (error) return toast.error(error.message);
    toast.success("Баланс обновлён");
    qc.invalidateQueries({ queryKey: ["user-profile", userId] });
    qc.invalidateQueries({ queryKey: ["clients"] });
  };

  const setRole = async (role: string) => {
    await supabase.from("user_roles").delete().eq("user_id", userId);
    if (role) {
      const { error } = await supabase
        .from("user_roles")
        .insert({ user_id: userId, role: role as any });
      if (error) return toast.error(error.message);
    }
    toast.success("Роль обновлена");
    qc.invalidateQueries({ queryKey: ["user-profile", userId] });
    qc.invalidateQueries({ queryKey: ["clients"] });
    qc.invalidateQueries({ queryKey: ["team"] });
  };

  if (!isOwner) return null;
  const isClient = (profile?.roles ?? []).length === 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link to="/customers">
            <ArrowLeft className="h-4 w-4 mr-1" /> К клиентам
          </Link>
        </Button>
      </div>
      <div>
        <h1 className="text-3xl font-bold">{profile?.full_name ?? "Без имени"}</h1>
        <p className="text-muted-foreground mt-1 font-mono text-xs">{userId}</p>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserIcon className="h-4 w-4" /> Учётная запись
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div>
              <span className="text-muted-foreground">Имя:</span> {profile?.full_name ?? "—"}
            </div>
            <div className="pt-1">
              <span className="text-muted-foreground mr-2">Роль:</span>
              {isClient ? (
                <Badge variant="outline">Клиент</Badge>
              ) : (
                (profile?.roles ?? []).map((r: string) => (
                  <Badge key={r} className="mr-1">
                    {ROLE_LABEL[r]}
                  </Badge>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wallet className="h-4 w-4" /> Баланс
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <div className="text-sm text-muted-foreground">Текущий баланс</div>
              <div className="text-3xl font-bold">{fmtMoney(Number(profile?.balance ?? 0))}</div>
            </div>
            <div className="flex items-end gap-2">
              <div className="space-y-1 flex-1">
                <label className="text-xs text-muted-foreground">Изменить баланс</label>
                <Input
                  type="number"
                  value={balance}
                  onChange={(e) => setBalanceInput(e.target.value)}
                />
              </div>
              <Button onClick={saveBalance}>
                <Save className="h-4 w-4 mr-1" /> Сохранить
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" /> Роль и полномочия
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="text-sm text-muted-foreground">
              Назначьте роль пользователю. Без роли пользователь является клиентом.
            </div>
            <Select
              onValueChange={(v) => setRole(v === "none" ? "" : v)}
              value={profile?.roles?.[0] ?? "none"}
            >
              <SelectTrigger className="md:w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Клиент</SelectItem>
                {isBoss && <SelectItem value="boss">BOSS CRM</SelectItem>}
                {isBoss && <SelectItem value="owner">Владелец точки</SelectItem>}
                <SelectItem value="manager">Менеджер</SelectItem>
                <SelectItem value="repair_master">Мастер по ремонту</SelectItem>
              </SelectContent>
            </Select>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-4 w-4" /> История действий
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Дата</TableHead>
                <TableHead>Действие</TableHead>
                <TableHead>Объект</TableHead>
                <TableHead>ID записи</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(logs ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                    Действий пока нет
                  </TableCell>
                </TableRow>
              )}
              {(logs ?? []).map((l: any) => (
                <TableRow key={l.id}>
                  <TableCell className="text-sm">
                    {new Date(l.created_at).toLocaleString("ru-RU")}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{ACTION_LABEL[l.action] ?? l.action}</Badge>
                  </TableCell>
                  <TableCell>{ENTITY_LABEL[l.entity] ?? l.entity}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {l.entity_id?.slice(0, 8) ?? "—"}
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
