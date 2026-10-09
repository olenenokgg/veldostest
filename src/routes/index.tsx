import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QuickExtendDialog, QuickReturnDialog } from "@/components/dashboard-rental-actions";
import { RentalDetailsDialog } from "@/routes/rentals";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fmtMoney } from "@/lib/format";
import { useLocationCtx } from "@/lib/location-context";
import {
  computeShiftMulti,
  computeCashBalanceMulti,
  moscowDayStart,
  fetchShiftDetails,
  payLabel,
  type ShiftDetails,
  type ShiftDetailRow,
} from "@/lib/shift-report";
import {
  AlarmClock,
  Banknote,
  ChevronRight,
  ClipboardCheck,
  Coins,
  CreditCard,
  KeyRound,
  Package,
  PackageSearch,
  QrCode,
  Receipt,
  RotateCcw,
  Tag,
  Wallet,
  Wrench,
} from "lucide-react";

const fmtDue = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
    : "—";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Дашборд — Veldos" },
      { name: "description", content: "Ежедневная аналитика пункта выдачи: аренды, возвраты, продления, ремонты, продажи и касса." },
      { property: "og:title", content: "Дашборд — Veldos" },
      { property: "og:description", content: "Ежедневная аналитика: аренды, возвраты, продления, ремонты, продажи и касса." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AppShell><Dashboard /></AppShell>,
});

const DETAIL_TITLES: Record<keyof ShiftDetails, string> = {
  active: "Активные аренды",
  issues: "Выдачи сегодня",
  returns: "Возвраты сегодня",
  extensions: "Продления сегодня",
  repairs: "Ремонты сегодня",
  partSales: "Продажи запчастей сегодня",
  bikeSales: "Продажи велосипедов сегодня",
  expenses: "Иные расходы сегодня",
};

function Dashboard() {
  const { isOwner, isManager, isMaster } = useAuth();
  const { locationId, cityId, locations, cities } = useLocationCtx();
  const [detailKey, setDetailKey] = useState<keyof ShiftDetails | null>(null);
  const qc = useQueryClient();
  const [extending, setExtending] = useState<any | null>(null);
  const [returning, setReturning] = useState<any | null>(null);
  const [duePage, setDuePage] = useState(1);
  const [stockPage, setStockPage] = useState(1);
  const [rentalDetailsId, setRentalDetailsId] = useState<string | null>(null);
  const { data: rentalDetails } = useQuery({
    queryKey: ["dashboard-rental-details", rentalDetailsId],
    enabled: !!rentalDetailsId,
    queryFn: async () => {
      const { data } = await supabase
        .from("rentals")
        .select("*, bike:bikes(*), customer:customers(*)")
        .eq("id", rentalDetailsId!)
        .maybeSingle();
      return data;
    },
  });
  const refreshAll = () => qc.invalidateQueries();

  // Scope: выбранный пункт → он один; иначе город → все его пункты; иначе все видимые пункты
  const cityLocationIds = locations.filter((l) => l.city_id === cityId).map((l) => l.id);
  const allVisibleIds = locations.map((l) => l.id);
  const scopeIds: string[] = locationId
    ? [locationId]
    : (cityLocationIds.length ? cityLocationIds : allVisibleIds);

  const scopeLabel = locationId
    ? (() => {
        const l = locations.find((x) => x.id === locationId);
        const c = cities.find((x) => x.id === l?.city_id);
        return l ? `${c?.name ?? ""} · ${l.name}` : "";
      })()
    : (cities.find((c) => c.id === cityId)?.name ?? "Все пункты");

  const noScope = scopeIds.length === 0;
  const staff = isOwner || isManager;
  const dayKey = moscowDayStart().date;

  const { data, isLoading } = useQuery({
    queryKey: ["dashboard-daily", scopeIds.join(","), dayKey],
    enabled: staff && scopeIds.length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { fromIso } = moscowDayStart();
      const to = new Date().toISOString();
      const scopeSet = new Set(scopeIds);
      const [shift, cash, activeQ] = await Promise.all([
        computeShiftMulti(scopeIds, fromIso, to),
        computeCashBalanceMulti(scopeIds),
        supabase.from("rentals").select("id,bike:bikes(location_id)").eq("status", "active"),
      ]);
      const activeInScope = (activeQ.data ?? []).filter((r: any) => scopeSet.has(r.bike?.location_id)).length;
      return { shift, cash, activeInScope };
    },
  });

  const { data: details } = useQuery({
    queryKey: ["dashboard-details", scopeIds.join(","), dayKey],
    enabled: staff && scopeIds.length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { fromIso } = moscowDayStart();
      return fetchShiftDetails(scopeIds, fromIso, new Date().toISOString());
    },
  });

  // Скоро возврат: аренды, истекающие в течение 24 часов (включая просроченные)
  const { data: dueSoon } = useQuery({
    queryKey: ["dashboard-due-soon", scopeIds.join(",")],
    enabled: staff && scopeIds.length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const in24h = new Date(Date.now() + 24 * 3600_000).toISOString();
      const { data: rows } = await supabase
        .from("rentals")
        .select("id,bike_id,contract_number,end_date,period,deposit,amount_paid,notes,payment_source,bike:bikes!inner(location_id,serial_number,model),customer:customers(full_name,phone)")
        .eq("status", "active")
        .in("bike.location_id", scopeIds)
        .lte("end_date", in24h)
        .order("end_date");
      if (rows) return rows as any[];
      const { data } = await supabase
        .from("rentals")
        .select("id,contract_number,end_date,payment_source,bike:bikes!inner(location_id,serial_number,model),customer:customers(full_name)")
        .eq("status", "active")
        .in("bike.location_id", scopeIds)
        .lte("end_date", in24h)
        .order("end_date");
      return (data ?? []) as any[];
    },
  });

  // Остатки по складу: товары с низким остатком (≤ 2 шт.)
  const { data: lowStock } = useQuery({
    queryKey: ["dashboard-low-stock", scopeIds.join(",")],
    enabled: staff && scopeIds.length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("products")
        .select("id,name,sku,stock,location_id")
        .in("location_id", scopeIds)
        .lte("stock", 2)
        .order("stock")
        .order("name");
      return (data ?? []) as any[];
    },
  });

  const d = data?.shift;
  const busy = isLoading || !d;
  const detailRows: ShiftDetailRow[] | undefined = detailKey ? details?.[detailKey] : undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Дашборд</h1>
        <p className="text-muted-foreground mt-1">
          {noScope
            ? "Сначала добавьте город и пункт выдачи"
            : `${scopeLabel} · сегодня с 00:00 (МСК)`}
        </p>
      </div>

      {isMaster && !staff && (
        <Card>
          <CardHeader><CardTitle>Ваши ремонты</CardTitle></CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-sm">
              Перейдите в раздел «Ремонты», чтобы добавить новую работу.
            </p>
          </CardContent>
        </Card>
      )}

      {staff && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Активных аренд"
              value={String(data?.activeInScope ?? 0)}
              icon={KeyRound}
              onDetails={() => setDetailKey("active")}
            />
            <StatCard
              label="Выдач сегодня"
              value={busy ? "—" : `${d.issues.count} шт.`}
              hint={busy ? undefined : fmtMoney(d.issues.amount)}
              icon={KeyRound}
              onDetails={() => setDetailKey("issues")}
            />
            <StatCard
              label="Возвратов сегодня"
              value={busy ? "—" : `${d.returns.count} шт.`}
              hint={busy ? undefined : (d.returns.amount ? `удержания ${fmtMoney(d.returns.amount)}` : "без удержаний")}
              icon={RotateCcw}
              onDetails={() => setDetailKey("returns")}
            />
            <StatCard
              label="Продлений сегодня"
              value={busy ? "—" : `${d.extensions.count} шт.`}
              hint={busy ? undefined : fmtMoney(d.extensions.amount)}
              icon={ClipboardCheck}
              onDetails={() => setDetailKey("extensions")}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Ремонтов сегодня"
              value={busy ? "—" : `${d.repairs.count} шт.`}
              hint={busy ? undefined : fmtMoney(d.repairs.amount)}
              icon={Wrench}
              onDetails={() => setDetailKey("repairs")}
            />
            <StatCard
              label="Продаж запчастей"
              value={busy ? "—" : `${d.partSales.count} шт.`}
              hint={busy ? undefined : fmtMoney(d.partSales.amount)}
              icon={Package}
              onDetails={() => setDetailKey("partSales")}
            />
            <StatCard
              label="Продаж велосипедов"
              value={busy ? "—" : `${d.bikeSales.count} шт.`}
              hint={busy ? undefined : fmtMoney(d.bikeSales.amount)}
              icon={Tag}
              onDetails={() => setDetailKey("bikeSales")}
            />
            <StatCard
              label="Иные расходы"
              value={busy ? "—" : `${d.expenses.count} шт.`}
              hint={busy ? undefined : `−${fmtMoney(d.expenses.amount)}`}
              icon={Wallet}
              onDetails={() => setDetailKey("expenses")}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Receipt className="h-4 w-4" /> Поступления сегодня
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Row label="QR" value={fmtMoney(d?.pay.qr ?? 0)} icon={QrCode} />
                <Row label="Карта" value={fmtMoney(d?.pay.card ?? 0)} icon={CreditCard} />
                <Row label="Наличные" value={fmtMoney(d?.pay.cash ?? 0)} icon={Banknote} />
                {!!d?.pay.other && <Row label="Другое (Яндекс.Про и пр.)" value={fmtMoney(d.pay.other)} icon={Coins} />}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Coins className="h-4 w-4" /> Итог дня
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Row label="Выручка сегодня" value={fmtMoney(d?.revenue ?? 0)} bold />
                <Row label="Иные расходы" value={`−${fmtMoney(d?.expenses.amount ?? 0)}`} />
                <Row label="Остаток в кассовом ящике" value={fmtMoney(data?.cash ?? 0)} bold />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlarmClock className="h-4 w-4" /> Скоро возврат
                  <span className="ml-1 text-sm font-normal text-muted-foreground">
                    {dueSoon ? `${dueSoon.length} шт.` : ""}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!dueSoon ? (
                  <p className="text-sm text-muted-foreground">Загрузка…</p>
                ) : dueSoon.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Нет аренд, истекающих в течение 24 часов.</p>
                ) : (
                  <>
                  <div>
                    {dueSoon.slice((duePage - 1) * PAGE, duePage * PAGE).map((r) => {
                      const overdue = r.end_date ? new Date(r.end_date).getTime() < Date.now() : false;
                      return (
                        <div key={r.id} className="flex items-start justify-between gap-3 py-2 border-b last:border-0">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setRentalDetailsId(r.id)}
                              className="text-sm font-medium text-left hover:underline hover:text-primary"
                            >
                              {r.customer?.full_name ?? "—"}
                            </button>
                            <div className="text-xs text-muted-foreground">
                              Вел. №{r.bike?.serial_number ?? "—"}{r.bike?.model ? ` · ${r.bike.model}` : ""}
                              {r.customer?.phone ? ` · ${r.customer.phone}` : ""}
                            </div>
                            <div className={`text-xs ${overdue ? "text-destructive font-medium" : "text-muted-foreground"}`}>
                              Договор №{r.contract_number ?? "—"} ·{" "}
                              {overdue ? "просрочена" : `до ${fmtDue(r.end_date)}`}
                            </div>
                            <div className="flex flex-wrap gap-2 mt-2">
                              <Button size="sm" variant="outline" onClick={() => setExtending(r)}>Продлить</Button>
                              <Button size="sm" variant="outline" onClick={() => setReturning(r)}>Завершить</Button>
                              <Button size="sm" variant="ghost" onClick={() => setRentalDetailsId(r.id)}>Договор</Button>
                            </div>
                          </div>
                          <div className="text-right shrink-0 text-xs text-muted-foreground whitespace-nowrap">
                            {payLabel(r.payment_source)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <Pager page={duePage} total={dueSoon.length} onChange={setDuePage} />
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <PackageSearch className="h-4 w-4" /> Остатки по складу
                  <span className="ml-1 text-sm font-normal text-muted-foreground">
                    {lowStock ? `${lowStock.length} позиц.` : ""}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!lowStock ? (
                  <p className="text-sm text-muted-foreground">Загрузка…</p>
                ) : lowStock.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Все позиции в достатке.</p>
                ) : (
                  <>
                  <div>
                    {lowStock.slice((stockPage - 1) * PAGE, stockPage * PAGE).map((p) => (
                      <div key={p.id} className="flex items-start justify-between gap-3 py-2 border-b last:border-0">
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{p.name}</div>
                          {p.sku && <div className="text-xs text-muted-foreground">Артикул: {p.sku}</div>}
                        </div>
                        <div className={`text-sm font-medium shrink-0 whitespace-nowrap ${Number(p.stock) === 0 ? "text-destructive" : ""}`}>
                          {Number(p.stock) === 0 ? "нет в наличии" : `${p.stock} шт.`}
                        </div>
                      </div>
                    ))}
                  </div>
                  <Pager page={stockPage} total={lowStock.length} onChange={setStockPage} />
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {detailKey && (
        <DetailDialog
          title={DETAIL_TITLES[detailKey]}
          rows={detailRows ?? []}
          showTotal={detailKey !== "active"}
          loading={!!detailKey && details === undefined}
          onClose={() => setDetailKey(null)}
        />
      )}
      <QuickExtendDialog rental={extending} onClose={() => setExtending(null)} onDone={() => { setExtending(null); refreshAll(); }} />
      <QuickReturnDialog rental={returning} onClose={() => setReturning(null)} onDone={() => { setReturning(null); refreshAll(); }} />
      {rentalDetailsId && rentalDetails && (
        <RentalDetailsDialog rental={rentalDetails} onClose={() => setRentalDetailsId(null)} />
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  onDetails,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: any;
  onDetails?: () => void;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">{label}</span>
          <Icon className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="mt-2 text-2xl font-bold">{value}</div>
        {hint && <div className="text-xs text-muted-foreground mt-1">{hint}</div>}
        {onDetails && (
          <Button
            variant="ghost"
            size="sm"
            className="mt-2 h-7 px-2 -ml-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={onDetails}
          >
            Подробнее <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function DetailDialog({
  title,
  rows,
  showTotal = true,
  loading,
  onClose,
}: {
  title: string;
  rows: ShiftDetailRow[];
  showTotal?: boolean;
  loading?: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {loading ? (
          <p className="text-sm text-muted-foreground">Загрузка…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Операций за сегодня нет.</p>
        ) : (
          <div>
            {rows.map((r, i) => (
              <div key={i} className="flex items-start justify-between gap-3 py-2 border-b last:border-0">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{r.title}</div>
                  {r.sub && <div className="text-xs text-muted-foreground break-words">{r.sub}</div>}
                </div>
                <div className="text-right shrink-0">
                  {!!r.amount && <div className="text-sm font-medium">{fmtMoney(r.amount)}</div>}
                  <div className="text-xs text-muted-foreground whitespace-nowrap">
                    {r.pay ? payLabel(r.pay) : ""}
                    {r.time ? `${r.pay ? " · " : ""}${r.time}` : ""}
                  </div>
                </div>
              </div>
            ))}
            {showTotal && (
              <div className="flex justify-between pt-3 text-sm font-bold">
                <span>Итого</span>
                <span>{fmtMoney(rows.reduce((s, r) => s + (Number(r.amount) || 0), 0))}</span>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Row({
  label,
  value,
  icon: Icon,
  bold,
}: {
  label: string;
  value: string;
  icon?: any;
  bold?: boolean;
}) {
  return (
    <div className={`flex items-center justify-between py-1.5 border-b last:border-0 ${bold ? "font-bold" : ""}`}>
      <span className="flex items-center gap-2 text-sm">
        {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
        {label}
      </span>
      <span>{value}</span>
    </div>
  );
}

const PAGE = 15;

function Pager({ page, total, onChange }: { page: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE));
  if (pages <= 1) return null;
  const cur = Math.min(page, pages);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
      <span className="text-xs text-muted-foreground">Стр. {cur} из {pages} · всего {total}</span>
      <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="outline" disabled={cur <= 1} onClick={() => onChange(cur - 1)}>‹</Button>
        {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
          <Button key={n} size="sm" variant={n === cur ? "default" : "outline"} onClick={() => onChange(n)}>{n}</Button>
        ))}
        <Button size="sm" variant="outline" disabled={cur >= pages} onClick={() => onChange(cur + 1)}>›</Button>
      </div>
    </div>
  );
}
