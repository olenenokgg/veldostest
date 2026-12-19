import { useServerFn } from "@tanstack/react-start";
import { revertAuditLog } from "@/lib/audit.functions";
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
import { Input } from "@/components/ui/input";
import { fmtMoney } from "@/lib/format";
import { useLocationCtx } from "@/lib/location-context";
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
  expenses: "Расход",
  product_sales: "Продажа товара",
  rental_extensions: "Продление",
  sale_bike_sales: "Продажа велосипеда",
  sale_bikes: "Велосипед на продажу",
};
const ACTION_LABEL: Record<string, string> = {
  INSERT: "Создание",
  UPDATE: "Изменение",
  DELETE: "Удаление",
};

function ActivityPage() {
  const { isOwner: isOwnerRole, isBoss, isManager, loading } = useAuth();
  const isOwner = isOwnerRole || isBoss || isManager;
  const { locationId, cityId, locations } = useLocationCtx();
  const cityLocationIds = (locations ?? []).filter((l) => !cityId || l.city_id === cityId).map((l) => l.id);
  const qc = useQueryClient();
  const [userFilter, setUserFilter] = useState<string>("all");
  const [entityFilter, setEntityFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [reverting, setReverting] = useState<string | null>(null);
  const revertFn = useServerFn(revertAuditLog);
  const [detailsLog, setDetailsLog] = useState<any | null>(null);

  const revert = async (log: any) => {
    const label = `${ACTION_LABEL[log.action] ?? log.action} · ${ENTITY_LABEL[log.entity] ?? log.entity}`;
    if (!confirm(`Откатить действие?\n\n${label}\n${new Date(log.created_at).toLocaleString("ru-RU")}`)) return;
    setReverting(log.id);
    let error: string | null = null;
    try { error = (await revertFn({ data: { logId: log.id } })).error; } catch { error = "Не удалось откатить"; }
    setReverting(null);
    if (error) {
      toast.error(error);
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
    queryKey: ["all-audit", locationId ?? cityId],
    enabled: !!isOwner,
    queryFn: async () => {
      const [
        { data: l },
        { data: profs },
        { data: bikes },
        { data: customers },
        { data: rentals },
        { data: repairs },
        { data: products },
      ] = await Promise.all([
        (() => {
          let q = supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(500);
          if (locationId) q = q.eq("location_id", locationId);
          else if (cityLocationIds.length > 0) q = q.in("location_id", cityLocationIds);
          return q;
        })(),
        supabase.from("profiles").select("id,full_name"),
        supabase.from("bikes").select("id,model,serial_number,color"),
        supabase.from("customers").select("id,full_name,phone"),
        supabase.from("rentals").select("id,contract_number,customer_id,bike_id"),
        supabase.from("repairs").select("id,bike_id,bike_label,description"),
        supabase.from("products").select("id,name"),
      ]);
      const profMap = new Map((profs ?? []).map((p) => [p.id, p.full_name as string | null]));
      const lookups = {
        profiles: profMap,
        bikes: new Map((bikes ?? []).map((b: any) => [b.id, `${b.model}${b.serial_number ? " · " + b.serial_number : ""}`])),
        customers: new Map((customers ?? []).map((c: any) => [c.id, c.full_name as string])),
        rentals: new Map((rentals ?? []).map((r: any) => [r.id, r])),
        repairs: new Map((repairs ?? []).map((r: any) => [r.id, r])),
        products: new Map((products ?? []).map((p: any) => [p.id, p.name as string])),
      };
      return {
        rows: (l ?? []).map((x: any) => ({ ...x, user_name: profMap.get(x.user_id) ?? null })),
        lookups,
      };
    },
  });

  const rows = logs?.rows ?? [];
  const lookups = logs?.lookups;

  const users = useMemo(() => {
    const m = new Map<string, string>();
    rows.forEach((l: any) => {
      if (l.user_id) m.set(l.user_id, l.user_name ?? l.user_id.slice(0, 8));
    });
    return Array.from(m.entries());
  }, [rows]);

  if (!loading && !isOwner) return <RedirectOnce to="/" />;

  const filtered = rows.filter(
    (l: any) =>
      (userFilter === "all" || l.user_id === userFilter) &&
      (entityFilter === "all" || l.entity === entityFilter) &&
      (!search.trim() ||
        [subjectLabel(l, lookups), describeLog(l, lookups), l.user_name ?? "", String(amountOf(l) ?? "")]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase())),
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
        <Input
          className="w-72"
          placeholder="Поиск: клиент, договор, велосипед, сумма"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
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
                <TableHead>Запись</TableHead>
                <TableHead>Что произошло</TableHead>
                <TableHead className="text-right">Сумма</TableHead>
                <TableHead className="text-right">Откат</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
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
                    {l.details?.revert_of && <Badge variant="secondary" className="ml-1">Отмена</Badge>}
                  </TableCell>
                  <TableCell className="text-sm">
                    <Badge className={ENTITY_COLOR[l.entity] ?? ""} variant="secondary">{ENTITY_LABEL[l.entity] ?? l.entity}</Badge>
                    <div className="text-muted-foreground text-xs">{subjectLabel(l, lookups)}</div>
                  </TableCell>
                  <TableCell>
                    <div className="max-w-md text-sm">{describeLog(l, lookups)}</div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 mt-1"
                      onClick={() => setDetailsLog(l)}
                    >
                      <Eye className="h-3.5 w-3.5 mr-1" /> Подробнее
                    </Button>
                  </TableCell>
                  <TableCell className="text-right font-semibold whitespace-nowrap">
                    {amountOf(l) != null ? fmtMoney(amountOf(l)) : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    {(isOwnerRole || isBoss) && !l.details?.revert_of && <Button
                      size="sm"
                      variant="ghost"
                      disabled={reverting === l.id}
                      onClick={() => revert(l)}
                      title="Отменить это действие"
                    >
                      <Undo2 className="h-4 w-4 mr-1" />
                      {reverting === l.id ? "..." : "Отменить"}
                    </Button>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={!!detailsLog} onOpenChange={(v) => !v && setDetailsLog(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {detailsLog
                ? `${ACTION_LABEL[detailsLog.action] ?? detailsLog.action} · ${ENTITY_LABEL[detailsLog.entity] ?? detailsLog.entity}`
                : ""}
            </DialogTitle>
          </DialogHeader>
          {detailsLog && <LogDetails log={detailsLog} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const FIELD_LABEL: Record<string, string> = {
  full_name: "Имя",
  phone: "Телефон",
  email: "Email",
  status: "Статус",
  model: "Модель",
  color: "Цвет",
  serial_number: "Серийный номер",
  price_week_1: "Цена (1 нед.)",
  price_week_2: "Цена (2 нед.)",
  price_month_1: "Цена (месяц)",
  stock: "Остаток",
  name: "Название",
  amount_paid: "Оплачено",
  deposit: "Залог",
  damage_charge: "Ущерб",
  deposit_returned: "Залог возвращён",
  returned_at: "Дата возврата",
  starts_at: "Начало",
  ends_at: "Окончание",
  period: "Период",
  contract_number: "№ договора",
  bike_id: "Велосипед",
  battery_ids: "АКБ",
  customer_id: "Клиент",
  location_id: "Пункт",
  description: "Описание",
  parts_cost: "Запчасти",
  labor_cost: "Работа",
  master_id: "Мастер",
  master_note: "Заметка мастера",
  role: "Роль",
  user_id: "Пользователь",
  archived: "В архиве",
  quantity: "Количество",
  price: "Цена",
  repair_note: "Заметка о ремонте",
  paid_at: "Дата оплаты",
  discount: "Скидка",
};

function fieldLabel(k: string) {
  return FIELD_LABEL[k] ?? k;
}

function fmtValue(v: any): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Да" : "Нет";
  if (Array.isArray(v)) return v.length ? `[${v.length}]` : "—";
  if (typeof v === "object") return JSON.stringify(v);
  const s = String(v);
  // ISO date detection
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d.toLocaleString("ru-RU");
  }
  return s.length > 120 ? s.slice(0, 120) + "…" : s;
}

const HIDDEN_KEYS = new Set([
  "id",
  "created_at",
  "updated_at",
  "documents",
  "document_overrides",
]);

type Lookups = {
  profiles: Map<string, string | null>;
  bikes: Map<string, string>;
  customers: Map<string, string>;
  rentals: Map<string, any>;
  repairs: Map<string, any>;
  products: Map<string, string>;
} | undefined;

const STATUS_LABEL: Record<string, string> = {
  available: "доступен",
  rented: "в аренде",
  maintenance: "в ремонте",
  reserved: "забронирован",
  pending: "ожидает",
  active: "активна",
  returned: "возвращена",
  paid: "оплачено",
  in_progress: "в работе",
  completed: "завершён",
  paid_out: "выплачено",
};

function statusText(v: any) {
  if (v == null || v === "") return "—";
  return STATUS_LABEL[String(v)] ?? String(v);
}

function resolveRef(key: string, id: any, L: Lookups): string | null {
  if (!id || !L) return null;
  if (key === "bike_id") return L.bikes.get(id) ?? null;
  if (key === "customer_id") return L.customers.get(id) ?? null;
  if (key === "product_id") return L.products.get(id) ?? null;
  if (key === "master_id" || key === "user_id" || key === "created_by")
    return L.profiles.get(id) ?? null;
  return null;
}

function subjectLabel(l: any, L: Lookups): string {
  const id = l.entity_id;
  if (!id) return "—";
  if (l.entity === "rentals") {
    const r = L?.rentals.get(id) ?? l.details?.new ?? l.details?.old ?? {};
    const num = r.contract_number ? `№${r.contract_number}` : `#${id.slice(0, 6)}`;
    const cust = r.customer_id ? L?.customers.get(r.customer_id) : null;
    const bike = r.bike_id ? L?.bikes.get(r.bike_id) : null;
    return [num, cust, bike].filter(Boolean).join(" · ");
  }
  if (l.entity === "bikes") {
    return L?.bikes.get(id) ?? l.details?.new?.model ?? l.details?.old?.model ?? id.slice(0, 8);
  }
  if (l.entity === "customers") {
    return L?.customers.get(id) ?? l.details?.new?.full_name ?? l.details?.old?.full_name ?? id.slice(0, 8);
  }
  if (l.entity === "repairs") {
    const r = L?.repairs.get(id) ?? l.details?.new ?? l.details?.old ?? {};
    const bike = r.bike_id ? L?.bikes.get(r.bike_id) : r.bike_label;
    return [bike, r.description].filter(Boolean).join(" · ") || id.slice(0, 8);
  }
  if (l.entity === "products") {
    return L?.products.get(id) ?? l.details?.new?.name ?? l.details?.old?.name ?? id.slice(0, 8);
  }
  const row = l.details?.new ?? l.details?.old ?? {};
  return row.full_name ?? row.model ?? row.name ?? row.description ?? id.slice(0, 8);
}

function describeLog(l: any, L: Lookups): string {
  const d = l.details ?? {};
  if (l.action === "INSERT") return "Создано";
  if (l.action === "DELETE") return "Удалено";
  if (l.action !== "UPDATE" || !d.old || !d.new) return "";

  const changed: string[] = [];
  for (const k of Object.keys(d.new)) {
    if (HIDDEN_KEYS.has(k)) continue;
    if (JSON.stringify(d.old[k]) !== JSON.stringify(d.new[k])) changed.push(k);
  }
  if (!changed.length) return "Без изменений полей";

  // Special-case common transitions for a natural sentence.
  const parts: string[] = [];
  if (changed.includes("archived")) {
    parts.push(d.new.archived ? "перенесено в архив" : "восстановлено из архива");
  }
  if (changed.includes("status")) {
    parts.push(`статус: ${statusText(d.old.status)} → ${statusText(d.new.status)}`);
  }
  if (changed.includes("returned_at") && !d.old.returned_at && d.new.returned_at) {
    parts.push("оформлен возврат");
  }
  if (changed.includes("paid_at") && !d.old.paid_at && d.new.paid_at) {
    parts.push("отмечено как оплаченное");
  }
  if (changed.includes("master_id")) {
    const oldM = d.old.master_id ? L?.profiles.get(d.old.master_id) ?? "—" : "—";
    const newM = d.new.master_id ? L?.profiles.get(d.new.master_id) ?? "—" : "—";
    parts.push(`мастер: ${oldM} → ${newM}`);
  }
  if (changed.includes("bike_id")) {
    parts.push(`велосипед: ${resolveRef("bike_id", d.old.bike_id, L) ?? "—"} → ${resolveRef("bike_id", d.new.bike_id, L) ?? "—"}`);
  }
  if (changed.includes("customer_id")) {
    parts.push(`клиент: ${resolveRef("customer_id", d.old.customer_id, L) ?? "—"} → ${resolveRef("customer_id", d.new.customer_id, L) ?? "—"}`);
  }

  const handled = new Set([
    "archived", "status", "returned_at", "paid_at", "master_id", "bike_id", "customer_id",
  ]);
  const rest = changed.filter((k) => !handled.has(k));
  if (rest.length) {
    parts.push(`изменено: ${rest.slice(0, 4).map(fieldLabel).join(", ")}${rest.length > 4 ? "…" : ""}`);
  }
  return parts.join("; ");
}

function LogDetails({ log }: { log: any }) {
  const d = log.details ?? {};
  const old = d.old ?? null;
  const nw = d.new ?? null;

  if (log.action === "UPDATE" && old && nw) {
    const keys = Object.keys(nw).filter(
      (k) => !HIDDEN_KEYS.has(k) && JSON.stringify(old[k]) !== JSON.stringify(nw[k]),
    );
    if (keys.length === 0)
      return <div className="text-sm text-muted-foreground">Изменений в полях не обнаружено.</div>;
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Поле</TableHead>
            <TableHead>Было</TableHead>
            <TableHead>Стало</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.map((k) => (
            <TableRow key={k}>
              <TableCell className="font-medium">{fieldLabel(k)}</TableCell>
              <TableCell className="text-muted-foreground text-sm break-words">
                {fmtValue(old[k])}
              </TableCell>
              <TableCell className="text-sm break-words">{fmtValue(nw[k])}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }

  const row = nw ?? old ?? d;
  if (!row || typeof row !== "object")
    return <div className="text-sm text-muted-foreground">Нет данных.</div>;
  const keys = Object.keys(row).filter((k) => !HIDDEN_KEYS.has(k));
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Поле</TableHead>
          <TableHead>Значение</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {keys.map((k) => (
          <TableRow key={k}>
            <TableCell className="font-medium">{fieldLabel(k)}</TableCell>
            <TableCell className="text-sm break-words">{fmtValue(row[k])}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const ENTITY_COLOR: Record<string, string> = {
  rentals: "bg-primary/15 text-primary",
  repairs: "bg-accent text-accent-foreground",
  products: "bg-secondary text-secondary-foreground",
  bookings: "bg-muted text-foreground",
};

function amountOf(l: any): number | null {
  const r = l.details?.new ?? l.details?.old ?? {};
  if (l.entity === "repairs") {
    if (r.total != null) return Number(r.total);
    const t = Number(r.labor_cost ?? 0) + Number(r.parts_cost ?? 0) - Number(r.discount ?? 0);
    return t || null;
  }
  for (const k of ["amount_paid", "total", "amount", "price"]) {
    if (r[k] != null && r[k] !== "" && !isNaN(Number(r[k]))) return Number(r[k]);
  }
  return null;
}
