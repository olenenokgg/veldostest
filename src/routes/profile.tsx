import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, AppRole } from "@/lib/auth";
import { RedirectOnce } from "@/components/redirect-once";
import { AppShell } from "@/components/app-shell";
import { ClientShell } from "@/components/client-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ShieldCheck, User as UserIcon, History, Wallet, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PaymentDialog } from "@/components/payment-dialog";
import { useState } from "react";
import { fmtMoney } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/profile")({ component: ProfileGate });

const ROLE_LABEL: Record<string, string> = {
  owner: "Владелец",
  manager: "Менеджер",
  repair_master: "Мастер по ремонту",
};

const PERMISSIONS: Record<AppRole, string[]> = {
  owner: [
    "Полный доступ ко всем разделам",
    "Управление сотрудниками и ролями",
    "Удаление любых записей (велосипеды, аренды, бронирования и т.д.)",
    "Просмотр истории действий всех пользователей",
    "Управление складом и ценами",
  ],
  manager: [
    "Управление арендами и бронированиями",
    "Управление каталогом велосипедов",
    "Работа со складом и продажами",
    "Просмотр клиентов и ремонтов",
  ],
  repair_master: ["Создание и обновление своих ремонтов", "Просмотр велосипедов и клиентов"],
};

const CLIENT_PERMISSIONS = [
  "Бронирование велосипедов онлайн",
  "Просмотр своих бронирований и истории",
  "Оплата бронирований",
];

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

function ProfileGate() {
  const { roles, loading } = useAuth();
  if (loading)
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Загрузка…
      </div>
    );
  const Shell = roles.length === 0 ? ClientShell : AppShell;
  return (
    <Shell>
      <ProfilePage />
    </Shell>
  );
}

function ProfilePage() {
  const { user, roles, loading } = useAuth();
  const [topup, setTopup] = useState(false);
  const [amount, setAmount] = useState("1000");

  const { data: profile, refetch: refetchProfile } = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("*").eq("id", user!.id).maybeSingle();
      return data;
    },
  });

  const { data: logs } = useQuery({
    queryKey: ["audit", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase
        .from("audit_logs")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(100);
      return data ?? [];
    },
  });

  if (!loading && !user) return <RedirectOnce to="/auth" />;

  const handleTopup = async () => {
    // Self-service top-up is disabled. Balance can only be credited by an
    // administrator (RLS + trigger enforce this on the server side too).
    toast.error("Пополнение баланса доступно только администратору");
  };

  if (!user) return null;

  const isClient = roles.length === 0;
  const perms = isClient ? CLIENT_PERMISSIONS : roles.flatMap((r) => PERMISSIONS[r] ?? []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Мой профиль</h1>
        <p className="text-muted-foreground mt-1">
          Личные данные, роль, полномочия и история действий.
        </p>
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
            <div>
              <span className="text-muted-foreground">Email:</span> {user.email}
            </div>
            <div>
              <span className="text-muted-foreground">ID:</span>{" "}
              <span className="font-mono text-xs">{user.id}</span>
            </div>
            <div className="pt-2">
              <span className="text-muted-foreground mr-2">Роль:</span>
              {isClient ? (
                <Badge variant="outline">Клиент</Badge>
              ) : (
                roles.map((r) => (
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
              <ShieldCheck className="h-4 w-4" /> Полномочия
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1.5 text-sm list-disc pl-5">
              {perms.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="h-4 w-4" /> Баланс
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div>
            <div className="text-sm text-muted-foreground">Текущий баланс</div>
            <div className="text-3xl font-bold">{fmtMoney(Number(profile?.balance ?? 0))}</div>
          </div>
          <div className="flex items-end gap-2 ml-auto">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">Сумма пополнения</label>
              <Input
                type="number"
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-36"
              />
            </div>
            <Button onClick={() => setTopup(true)}>
              <Plus className="h-4 w-4 mr-1" /> Пополнить
            </Button>
          </div>
          <PaymentDialog
            open={topup}
            onOpenChange={setTopup}
            amount={Number(amount) || 0}
            title={`Пополнение баланса на ${fmtMoney(Number(amount) || 0)}`}
            onPaid={handleTopup}
          />
        </CardContent>
      </Card>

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
