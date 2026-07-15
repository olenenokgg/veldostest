import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { RedirectOnce } from "@/components/redirect-once";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Undo2, Eye } from "lucide-react";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/activity")({
  component: () => (
    <AppShell>
      <ActivityPage />
    </AppShell>
  ),
});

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

function ActivityPage() {
  const { isOwner, loading } = useAuth();
  const qc = useQueryClient();
  const [userFilter, setUserFilter] = useState<string>("all");
  const [entityFilter, setEntityFilter] = useState<string>("all");
  const [reverting, setReverting] = useState<string | null>(null);
  const [detailsLog, setDetailsLog] = useState<any | null>(null);

  const revert = async (log: any) => {
    const label = `${ACTION_LABEL[log.action] ?? log.action} · ${ENTITY_LABEL[log.entity] ?? log.entity}`;
    if (!confirm(`Откатить действие?\n\n${label}\n${new Date(log.created_at).toLocaleString("ru-RU")}`)) return;
    setReverting(log.id);
    const { error } = await (supabase as any).rpc("revert_audit", { p_log_id: log.id });
    setReverting(null);
    if (error) {
      toast.error(error.message ?? "Не удалось откатить");
      return;
    }
    toast.success("Действие отменено");
    qc.invalidateQueries({ queryKey: ["all-audit"] });
    qc.invalidateQueries({ queryKey: ["rentals"] });
    qc.invalidateQueries({ queryKey: ["bikes"] });
    qc.invalidateQueries({ queryKey: ["repairs"] });
    qc.invalidateQueries({ queryKey: ["products"] });
    qc.invalidateQueries({ queryKey: ["customers"] });
    qc.invalidateQueries({ queryKey: ["bookings"] });
  };

  const { data: logs } = useQuery({
    queryKey: ["all-audit"],
    enabled: !!isOwner,
    queryFn: async () => {
      const [{ data: l }, { data: profs }] = await Promise.all([
        supabase
          .from("audit_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500),
        supabase.from("profiles").select("id,full_name"),
      ]);
      const map = new Map((profs ?? []).map((p) => [p.id, p.full_name as string | null]));
      return (l ?? []).map((x: any) => ({ ...x, user_name: map.get(x.user_id) ?? null }));
    },
  });

  const users = useMemo(() => {
    const m = new Map<string, string>();
    (logs ?? []).forEach((l: any) => {
      if (l.user_id) m.set(l.user_id, l.user_name ?? l.user_id.slice(0, 8));
    });
    return Array.from(m.entries());
  }, [logs]);

  if (!loading && !isOwner) return <RedirectOnce to="/" />;

  const filtered = (logs ?? []).filter(
    (l: any) =>
      (userFilter === "all" || l.user_id === userFilter) &&
      (entityFilter === "all" || l.entity === entityFilter),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Журнал действий</h1>
        <p className="text-muted-foreground mt-1">
          Все изменения, выполненные пользователями системы.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Select value={userFilter} onValueChange={setUserFilter}>
          <SelectTrigger className="w-64">
            <SelectValue placeholder="Пользователь" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все пользователи</SelectItem>
            {users.map(([id, name]) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={entityFilter} onValueChange={setEntityFilter}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Объект" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все объекты</SelectItem>
            {Object.entries(ENTITY_LABEL).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Дата</TableHead>
                <TableHead>Пользователь</TableHead>
                <TableHead>Действие</TableHead>
                <TableHead>Объект</TableHead>
                <TableHead>ID записи</TableHead>
                <TableHead className="text-right">Откат</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    Записей нет
                  </TableCell>
                </TableRow>
              )}
              {filtered.map((l: any) => (
                <TableRow key={l.id}>
                  <TableCell className="text-sm whitespace-nowrap">
                    {new Date(l.created_at).toLocaleString("ru-RU")}
                  </TableCell>
                  <TableCell>
                    {l.user_name ?? (
                      <span className="text-muted-foreground font-mono text-xs">
                        {l.user_id?.slice(0, 8) ?? "—"}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{ACTION_LABEL[l.action] ?? l.action}</Badge>
                  </TableCell>
                  <TableCell>{ENTITY_LABEL[l.entity] ?? l.entity}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {l.entity_id?.slice(0, 8) ?? "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={reverting === l.id}
                      onClick={() => revert(l)}
                      title="Отменить это действие"
                    >
                      <Undo2 className="h-4 w-4 mr-1" />
                      {reverting === l.id ? "..." : "Отменить"}
                    </Button>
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
