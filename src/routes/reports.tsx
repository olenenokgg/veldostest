import { repairIncomeFilter, repairIncomeDate } from "@/lib/repair-income";
import { saleRevenue, salesCommission as salesCommissionOf, salesSummary } from "@/lib/product-sales";
import { returnChargeCommission } from "@/lib/shift-report";
import { amountBySource, paymentCommissionRate, paymentParts } from "@/lib/finance";
import { fetchAllRows, returnChargeTotals } from "@/lib/report-data";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, useEffect, useRef, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtMoney } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { useLocationCtx } from "@/lib/location-context";
import { Download, FileText } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/reports")({
  head: () => ({ meta: [
    { title: "Отчёты — Veldos" },
    { name: "description", content: "Выручка, прибыль и способы оплаты по точкам Veldos." },
    { property: "og:title", content: "Отчёты — Veldos" },
    { property: "og:description", content: "Выручка, прибыль и способы оплаты по точкам Veldos." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppShell><ReportsPage /></AppShell>,
});

type RentPayment = { date: string; kind: string; contract: string; bike: string; customer: string; amount: number; source: string | null };
type DetailRow = { date: string; title: string; sub?: string; amount: number; source: string | null; net?: number };
const PS_LABEL: Record<string, string> = { qr: "Qr", card: "Карта", cash: "Наличные", yandex_pro: "Яндекс Про", bank_transfer: "Безналичная оплата" };
const DETAIL_TITLES: Record<string, string> = {
  rent: "Аренда: выдачи и продления", charges: "Удержания за ущерб и прочее", deposits: "Залоги",
  sales: "Продажи запчастей", bikeSales: "Продажа велосипедов", repairs: "Ремонты", expenses: "Прочие расходы",
};

function DetailsDialog({ k, rows, onClose }: { k: string | null; rows: DetailRow[]; onClose: () => void }) {
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const hasNet = rows.some((r) => r.net != null);
  const net = rows.reduce((s, r) => s + (r.net ?? r.amount), 0);
  const bySrc: Record<string, number> = {};
  for (const r of rows) if (r.source) bySrc[r.source] = (bySrc[r.source] ?? 0) + r.amount;
  return (
    <Dialog open={!!k} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{k ? DETAIL_TITLES[k] : ""}</DialogTitle></DialogHeader>
        <div className="text-sm space-y-1">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <span>Записей: <b>{rows.length}</b></span>
            <span>Сумма: <b>{fmtMoney(total)}</b></span>
            {hasNet && <span>После комиссий: <b>{fmtMoney(net)}</b></span>}
          </div>
          {Object.keys(bySrc).length > 0 && (
            <div className="flex flex-wrap gap-x-4 text-muted-foreground">
              {Object.entries(bySrc).map(([s, v]) => <span key={s}>{PS_LABEL[s] ?? s}: {fmtMoney(v)}</span>)}
            </div>
          )}
        </div>
        <div className="divide-y border rounded-md">
          {rows.length === 0 && <div className="p-3 text-sm text-muted-foreground">Нет записей за период</div>}
          {rows.map((r, i) => (
            <div key={i} className="flex items-start justify-between gap-3 p-2 text-sm">
              <div className="min-w-0">
                <div className="font-medium">{r.title}</div>
                {r.sub && <div className="text-xs text-muted-foreground">{r.sub}</div>}
                <div className="text-xs text-muted-foreground">{r.date ? new Date(r.date).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" }) : "—"}</div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-semibold">{fmtMoney(r.amount)}</div>
                {r.source && <div className="text-xs text-muted-foreground">{PS_LABEL[r.source] ?? r.source}</div>}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Preset = "day" | "week" | "month" | "year" | "all" | "custom";

const presetRange = (p: Preset): { from: Date; to: Date } => {
  const now = new Date();
  const to = new Date();
  const from = new Date();
  if (p === "day") from.setHours(0, 0, 0, 0);
  else if (p === "week") from.setDate(now.getDate() - 7);
  else if (p === "month") from.setMonth(now.getMonth() - 1);
  else if (p === "year") from.setFullYear(now.getFullYear() - 1);
  else if (p === "all") from.setFullYear(2000, 0, 1);
  return { from, to };
};

const presetLabel: Record<Preset, string> = {
  day: "Сегодня", week: "Неделя", month: "Месяц", year: "Год", all: "Всё время", custom: "Период",
};

function ReportsPage() {
  const { isOwner } = useAuth();
  const { cities, locations, locationId } = useLocationCtx();
  const [preset, setPreset] = useState<Preset>("month");
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");
  // scope: "all" | city:<id> | loc:<id>
  const [scope, setScope] = useState<string>(locationId ? `loc:${locationId}` : "all");
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const scopeTouched = useRef(false);

  // По умолчанию показываем отчёт по пункту, выбранному в шапке
  useEffect(() => {
    if (scopeTouched.current) return;
    if (locationId) setScope(`loc:${locationId}`);
  }, [locationId]);

  const handleScopeChange = (v: string) => {
    scopeTouched.current = true;
    setScope(v);
  };

  const range = useMemo(() => {
    if (preset === "custom") {
      const f = from ? new Date(from) : new Date(2000, 0, 1);
      const t = to ? new Date(to + "T23:59:59") : new Date();
      return { from: f, to: t };
    }
    return presetRange(preset);
  }, [preset, from, to]);

  const scopeLocationIds = useMemo<string[] | null>(() => {
    if (scope === "all") return null;
    if (scope.startsWith("loc:")) return [scope.slice(4)];
    if (scope.startsWith("city:")) {
      const cId = scope.slice(5);
      return locations.filter((l) => l.city_id === cId).map((l) => l.id);
    }
    return null;
  }, [scope, locations]);

  const scopeLabel = useMemo(() => {
    if (scope === "all") return "Все города и пункты";
    if (scope.startsWith("loc:")) {
      const l = locations.find((x) => x.id === scope.slice(4));
      const c = cities.find((x) => x.id === l?.city_id);
      return l ? `${c?.name ?? ""} · ${l.name}` : "—";
    }
    if (scope.startsWith("city:")) {
      const c = cities.find((x) => x.id === scope.slice(5));
      return c ? `Город: ${c.name}` : "—";
    }
    return "—";
  }, [scope, locations, cities]);

  const { data, isLoading } = useQuery({
    queryKey: ["report", preset, from, to, scope],
    queryFn: async () => {
      const fromIso = range.from.toISOString();
      const toIso = range.to.toISOString();

      // Resolve filter helpers
      const locFilter = scopeLocationIds; // null = no scope (all)
      let bikeIds: string[] | null = null;
      let productIds: string[] | null = null;
      let saleBikeIds: string[] | null = null;
      if (locFilter !== null) {
        if (locFilter.length === 0) {
          return {
            itemsSold: 0, salesTotal: 0, salesCost: 0, salesProfit: 0, salesCommission: 0, chargesCommission: 0, writtenOffQty: 0, writtenOffCost: 0,
            rentalsTotal: 0, damageTotal: 0, otherChargeTotal: 0, depositIn: 0, depositOut: 0, depositWithheld: 0, activeDepositTotal: 0,
            yandexCommission: 0, qrCommission: 0,
            rentalsYandexCommission: 0, rentalsQrCommission: 0, rentalsCardCommission: 0,
            repairsYandexCommission: 0, repairsQrCommission: 0, repairsCardCommission: 0, cardCommission: 0,
            rentalsNet: 0,
            repairsRevenue: 0, repairsParts: 0, masterPayouts: 0, repairsProfit: 0,
            stockValueCost: 0, stockValueRetail: 0, intakeCost: 0, intakeCount: 0,
            totalProfit: 0, incomeQR: 0, incomeCash: 0, incomeYandex: 0, incomeCard: 0, incomeBankTransfer: 0,
            expensesTotal: 0, expensesCount: 0, perExpense: [],
            perProduct: [], products: [], salesCount: 0, rentalsCount: 0, repairsCount: 0,
            bikeSaleItems: 0, bikeSaleTotal: 0, bikeSaleCost: 0, bikeSaleProfit: 0, bikeSaleCount: 0, perBikeSale: [],
          };
        }
        const [{ data: bs }, { data: ps }, { data: sbs }] = await Promise.all([
          supabase.from("bikes").select("id").in("location_id", locFilter),
          (supabase.from("products") as any).select("id").in("location_id", locFilter),
          (supabase.from("sale_bikes") as any).select("id").in("location_id", locFilter),
        ]);
        bikeIds = (bs ?? []).map((x: any) => x.id);
        productIds = (ps ?? []).map((x: any) => x.id);
        saleBikeIds = (sbs ?? []).map((x: any) => x.id);
      }

      const salesQ = supabase.from("product_sales")
        .select("id,quantity,unit_price,unit_cost,total,payment_source,payment_splits,created_at,product_id,product:products(name,cost,price,location_id)")
        .gte("created_at", fromIso).lte("created_at", toIso).order("created_at");
      const rentalsQ = supabase.from("rentals")
        .select("id,amount_paid,deposit,deposit_returned,damage_charge,other_charge,damage_payment_source,damage_payment_splits,payment_source,payment_splits,created_at,start_date,returned_at,status,bike_id,archived,contract_number,bike:bikes(serial_number,model),customer:customers(full_name)")
        .neq("status", "pending")
        // Аренда считается по дате выдачи, как в отчёте смены, а не по дате создания договора
        .gte("start_date", fromIso).lte("start_date", toIso).order("start_date");
      // Продления — по дате оплаты продления
      const extQ = (supabase.from("rental_extensions") as any)
        .select("id,rental_id,amount,payment_source,payment_splits,created_at,location_id,rental:rentals(contract_number,status,bike_id,bike:bikes(serial_number,model),customer:customers(full_name))")
        .gte("created_at", fromIso).lte("created_at", toIso).order("created_at");
      // Возвраты залога — по дате возврата, а не по дате создания договора
      const returnedQ = supabase.from("rentals")
        .select("id,deposit,deposit_returned,damage_charge,other_charge,damage_payment_source,damage_payment_splits,returned_at,bike_id,contract_number,bike:bikes(serial_number,model),customer:customers(full_name)")
        .not("returned_at", "is", null)
        .gte("returned_at", fromIso).lte("returned_at", toIso);
      const repairsQ = (supabase.from("repairs") as any)
        .select("id,repair_number,bike_label,parts_cost,labor_cost,parts_qty,discount,total_override,payment_source,payment_splits,created_at,completed_at,debt_paid_at,status,master_id,bike_id,location_id,product:products(name,cost),parts:repair_parts(qty,unit_cost)")
        .in("status", ["completed", "paid_out"])
        .or(repairIncomeFilter(fromIso, toIso));
      const productsQ = (supabase.from("products") as any).select("id,name,sku,stock,price,cost,location_id,created_at").not("location_id", "is", null).order("name");
      const expensesQ = (supabase.from("expenses") as any)
        .select("id,amount,category,note,spent_at,location_id")
        .gte("spent_at", fromIso).lte("spent_at", toIso);
      const bikeSalesQ = (supabase.from("sale_bike_sales") as any)
        .select("id,quantity,unit_price,unit_cost,total,created_at,sale_bike_id,sale_bike:sale_bikes(name,cost,location_id)")
        .gte("created_at", fromIso).lte("created_at", toIso);


      const writeoffsQ = (supabase.from("product_writeoffs") as any)
        .select("id,qty,created_at,product_id,product:products(cost)")
        .gte("created_at", fromIso).lte("created_at", toIso);

      if (productIds !== null) {
        salesQ.in("product_id", productIds);
        writeoffsQ.in("product_id", productIds);
        productsQ.in("location_id", locFilter!);
      }
      if (bikeIds !== null) {
        rentalsQ.in("bike_id", bikeIds);
        returnedQ.in("bike_id", bikeIds);
      }
      if (saleBikeIds !== null) {
        bikeSalesQ.in("sale_bike_id", saleBikeIds);
      }
      if (locFilter !== null) {
        expensesQ.in("location_id", locFilter);
        repairsQ.in("location_id", locFilter);
        extQ.in("location_id", locFilter);
      }

      // Active deposit (separate, no period filter)
      const activeDepQ = supabase.from("rentals").select("deposit,bike_id")
        .in("status", ["active", "pending", "overdue"]).eq("archived", false);
      if (bikeIds !== null) activeDepQ.in("bike_id", bikeIds);

      // Все строки периода, страницами: длинный период не обрезается на лимите выдачи
      const [sales, rentals, returnedRes, repairs, products, activeDep, bikeSales, expensesRes, extRes, writeoffsRes] = (await Promise.all(
        [salesQ, rentalsQ, returnedQ, repairsQ, productsQ, activeDepQ, bikeSalesQ, expensesQ, extQ, writeoffsQ].map((q) => fetchAllRows(q)),
      )).map((rows) => ({ data: rows }));

      const unitCostOf = (r: any) =>
        r.unit_cost != null ? Number(r.unit_cost) : Number(r.product?.cost ?? r.sale_bike?.cost ?? 0);

      // Списания (и старые «продажи за 0 ₽») не входят в выручку и себестоимость проданного
      const { sold: salesRows, itemsSold, salesCount, salesTotal, salesCost, salesProfit: salesGrossProfit, writtenOffQty, writtenOffCost } =
        salesSummary((sales.data ?? []) as any[], (writeoffsRes.data ?? []) as any[]);
      // Комиссия за приём оплаты уменьшает прибыль с продаж так же, как с аренды и ремонтов
      const salesCommission = salesCommissionOf(salesRows as any[]);
      const salesProfit = salesGrossProfit - salesCommission;
      const rowRevenue = saleRevenue;

      const rentalsRows = (rentals.data ?? []) as any[];
      const extRows = ((extRes.data ?? []) as any[]).filter((e) => e.rental?.status !== "pending");
      // Продления, уже включённые в «Оплачено» договоров периода — вычитаем, чтобы считать их по дате оплаты
      const extByRental: Record<string, number> = {};
      if (rentalsRows.length) {
        const ids = rentalsRows.map((r) => r.id);
        for (let i = 0; i < ids.length; i += 200) {
          const allExt = await fetchAllRows<any>((supabase.from("rental_extensions") as any).select("rental_id,amount").in("rental_id", ids.slice(i, i + 200)));
          for (const e of allExt) extByRental[e.rental_id] = (extByRental[e.rental_id] ?? 0) + Number(e.amount || 0);
        }
      }
      const rentPayments: RentPayment[] = [
        // Разделённая оплата (часть картой, часть наличными) — отдельной строкой на каждый способ
        ...rentalsRows.flatMap((r) => paymentParts(r.payment_source, r.payment_splits,
          Math.max(0, Number(r.amount_paid || 0) - (extByRental[r.id] ?? 0))).map((part) => ({
          date: r.start_date, kind: "Выдача", contract: r.contract_number ?? "—",
          bike: r.bike ? `№${r.bike.serial_number ?? "—"} ${r.bike.model ?? ""}` : "—",
          customer: r.customer?.full_name ?? "—",
          amount: part.amount,
          source: r.payment_source ? part.source : null,
        }))),
        ...extRows.flatMap((e) => paymentParts(e.payment_source, e.payment_splits, Number(e.amount || 0)).map((part) => ({
          date: e.created_at, kind: "Продление", contract: e.rental?.contract_number ?? "—",
          bike: e.rental?.bike ? `№${e.rental.bike.serial_number ?? "—"} ${e.rental.bike.model ?? ""}` : "—",
          customer: e.rental?.customer?.full_name ?? "—",
          amount: part.amount,
          source: e.payment_source ? part.source : null,
        }))),
      ].sort((a, b) => a.date.localeCompare(b.date));
      const rentalsTotal = rentPayments.reduce((s, p) => s + p.amount, 0);

      // Залоги: внесено — по договорам, созданным в периоде;
      // возвращено/удержано — по договорам, закрытым в периоде
      const returnedRows = (returnedRes.data ?? []) as any[];
      // Удержания и доплаты при возврате — по дню возврата, как в смене
      const { damageTotal, otherChargeTotal } = returnChargeTotals(returnedRows);
      const chargesCommission = returnChargeCommission(returnedRows);
      const depositIn = rentalsRows.reduce((s, r: any) => s + Number(r.deposit || 0), 0);
      const depositOut = returnedRows.reduce((s, r: any) => s + Number(r.deposit_returned || 0), 0);
      const depositWithheld = returnedRows.reduce(
        (s, r: any) => s + (Number(r.deposit || 0) - Number(r.deposit_returned || 0)), 0);
      const activeDepositTotal = (activeDep.data ?? []).reduce((s, r: any) => s + Number(r.deposit || 0), 0);


      const repairsRows = (repairs.data ?? []) as any[];
      // Итог ремонта: ручная сумма, иначе (работа + детали) со скидкой
      const repairTotal = (r: any) => {
        if (r.total_override != null) return Number(r.total_override);
        const sub = Number(r.parts_cost || 0) + Number(r.labor_cost || 0);
        return Math.max(0, sub * (1 - Number(r.discount || 0) / 100));
      };
      const repairsRevenue = repairsRows.reduce((s: number, r: any) => s + repairTotal(r), 0);
      const repairPartsCost = (r: any) => {
        const parts = Array.isArray(r.parts) ? r.parts : [];
        if (parts.length) return parts.reduce((a: number, p: any) => a + Number(p.qty || 0) * Number(p.unit_cost || 0), 0);
        return Number(r.product?.cost || 0) * Number(r.parts_qty || 0);
      };
      const repairsParts = repairsRows.reduce((s: number, r: any) => s + repairPartsCost(r), 0);

      const masterIds = Array.from(new Set(repairsRows.map((r: any) => r.master_id).filter(Boolean))) as string[];
      let percentMap: Record<string, number> = {};
      if (masterIds.length) {
        const { data: profs } = await supabase.from("profiles").select("id,master_percent").in("id", masterIds);
        percentMap = Object.fromEntries((profs ?? []).map((p: any) => [p.id, Number(p.master_percent || 0)]));
      }
      const masterPayouts = repairsRows.reduce(
        (s: number, r: any) => s + Number(r.labor_cost || 0) * (percentMap[r.master_id] ?? 0) / 100, 0
      );

      // Ставки комиссий — общие с остальным приложением (finance.ts)
      const yandexProCommissionRate = paymentCommissionRate("yandex_pro");
      const qrCommissionRate = paymentCommissionRate("qr");
      const cardCommissionRate = paymentCommissionRate("card");

      const rentalsByPS = (src: string) =>
        rentPayments.reduce((s: number, p) => s + (p.source === src ? p.amount : 0), 0);
      const repairsByPS = (src: string) =>
        repairsRows.reduce((s: number, r: any) =>
          s + amountBySource(src, r.payment_source ?? "__none", r.payment_splits, repairTotal(r)), 0);

      const rentalsYandexCommission = rentalsByPS("yandex_pro") * yandexProCommissionRate;
      const rentalsQrCommission = rentalsByPS("qr") * qrCommissionRate;
      const repairsYandexCommission = repairsByPS("yandex_pro") * yandexProCommissionRate;
      const repairsQrCommission = repairsByPS("qr") * qrCommissionRate;
      const rentalsCardCommission = rentalsByPS("card") * cardCommissionRate;
      const repairsCardCommission = repairsByPS("card") * cardCommissionRate;
      const cardCommission = rentalsCardCommission + repairsCardCommission;
      const yandexCommission = rentalsYandexCommission + repairsYandexCommission;
      const qrCommission = rentalsQrCommission + repairsQrCommission;

      const rentalsNet = rentalsTotal - rentalsYandexCommission - rentalsQrCommission - rentalsCardCommission;
      const repairsProfit = repairsRevenue - repairsParts - masterPayouts - repairsYandexCommission - repairsQrCommission - repairsCardCommission;

      // Income by payment method (rentals + repairs)
      const incomeQR = rentalsByPS("qr") + repairsByPS("qr");
      const incomeCash = rentalsByPS("cash") + repairsByPS("cash");
      const incomeYandex = rentalsByPS("yandex_pro") + repairsByPS("yandex_pro");
      const incomeCard = rentalsByPS("card") + repairsByPS("card");
      const incomeBankTransfer = rentalsByPS("bank_transfer") + repairsByPS("bank_transfer");

      const perProduct: Record<string, { name: string; qty: number; revenue: number; cost: number }> = {};
      for (const s of salesRows as any[]) {
        const name = s.product?.name ?? "—";
        if (!perProduct[name]) perProduct[name] = { name, qty: 0, revenue: 0, cost: 0 };
        perProduct[name].qty += Number(s.quantity || 0);
        perProduct[name].revenue += rowRevenue(s);
        perProduct[name].cost += unitCostOf(s) * Number(s.quantity || 0);
      }

      // Stock blocks
      const productsRows = (products.data ?? []) as any[];
      const stockValueCost = productsRows.reduce((s, p) => s + Number(p.cost || 0) * Number(p.stock || 0), 0);
      const stockValueRetail = productsRows.reduce((s, p) => s + Number(p.price || 0) * Number(p.stock || 0), 0);
      const newProductsInPeriod = productsRows.filter((p) => {
        const t = new Date(p.created_at).getTime();
        return t >= range.from.getTime() && t <= range.to.getTime();
      });
      const intakeCost = newProductsInPeriod.reduce((s, p) => s + Number(p.cost || 0) * Number(p.stock || 0), 0);

      // Bike sales aggregates
      const bikeSaleRows = (bikeSales.data ?? []) as any[];
      const bikeSaleItems = bikeSaleRows.reduce((s, r) => s + Number(r.quantity || 0), 0);
      const bikeSaleTotal = bikeSaleRows.reduce((s, r) => s + Number(r.total || 0), 0);
      const bikeSaleCost = bikeSaleRows.reduce((s, r) => s + unitCostOf(r) * Number(r.quantity || 0), 0);
      const bikeSaleProfit = bikeSaleTotal - bikeSaleCost;
      const perBikeSaleMap: Record<string, { name: string; qty: number; revenue: number; cost: number }> = {};
      for (const r of bikeSaleRows) {
        const name = r.sale_bike?.name ?? "—";
        if (!perBikeSaleMap[name]) perBikeSaleMap[name] = { name, qty: 0, revenue: 0, cost: 0 };
        perBikeSaleMap[name].qty += Number(r.quantity || 0);
        perBikeSaleMap[name].revenue += Number(r.total || 0);
        perBikeSaleMap[name].cost += unitCostOf(r) * Number(r.quantity || 0);
      }

      // Прочие расходы (касса)
      const expenseRows = (expensesRes.data ?? []) as any[];
      const expensesTotal = expenseRows.reduce((s: number, e: any) => s + Number(e.amount || 0), 0);
      const perExpenseMap: Record<string, { name: string; amount: number }> = {};
      for (const e of expenseRows) {
        const name = e.category?.trim() || "Без категории";
        if (!perExpenseMap[name]) perExpenseMap[name] = { name, amount: 0 };
        perExpenseMap[name].amount += Number(e.amount || 0);
      }

      const totalProfit = -expensesTotal + salesProfit + rentalsNet + damageTotal + otherChargeTotal - chargesCommission + repairsProfit + bikeSaleProfit;

      return {
        itemsSold, salesTotal, salesCost, salesProfit, salesCommission, chargesCommission, writtenOffQty, writtenOffCost,
        rentalsTotal, damageTotal, otherChargeTotal, depositIn, depositOut, depositWithheld, activeDepositTotal,
        yandexCommission, qrCommission,
        rentalsYandexCommission, rentalsQrCommission, rentalsCardCommission,
        repairsYandexCommission, repairsQrCommission, repairsCardCommission, cardCommission,
        rentalsNet,
        repairsRevenue, repairsParts, masterPayouts, repairsProfit,
        stockValueCost, stockValueRetail, intakeCost, intakeCount: newProductsInPeriod.length,
        totalProfit, incomeQR, incomeCash, incomeYandex, incomeCard, incomeBankTransfer,
        expensesTotal, expensesCount: expenseRows.length, perExpense: Object.values(perExpenseMap),
        perProduct: Object.values(perProduct),
        products: productsRows,
        salesCount,
        rentalsCount: rentalsRows.length,
        repairsCount: repairsRows.length,
        bikeSaleItems, bikeSaleTotal, bikeSaleCost, bikeSaleProfit,
        bikeSaleCount: bikeSaleRows.length,
        perBikeSale: Object.values(perBikeSaleMap),
        details: {
          rent: rentPayments.map((p) => ({
            date: p.date, title: `${p.kind} · дог. ${p.contract}`, sub: `${p.customer} · ${p.bike}`,
            amount: p.amount, source: p.source,
            net: p.amount * (1 - paymentCommissionRate(p.source)),
          })),
          charges: returnedRows.filter((r) => Number(r.damage_charge || 0) + Number(r.other_charge || 0) > 0).flatMap((r) => paymentParts(r.damage_payment_source, r.damage_payment_splits, Number(r.damage_charge || 0) + Number(r.other_charge || 0)).map((part) => ({
            date: r.returned_at, title: `Дог. ${r.contract_number ?? "—"}`, sub: `${r.customer?.full_name ?? "—"} · ${r.bike ? `№${r.bike.serial_number ?? "—"} ${r.bike.model ?? ""}` : "—"} · ущерб ${fmtMoney(Number(r.damage_charge || 0))} · прочее ${fmtMoney(Number(r.other_charge || 0))}`,
            amount: part.amount, source: r.damage_payment_source ? part.source : null,
          }))),
          deposits: [
            ...rentalsRows.filter((r) => Number(r.deposit || 0) > 0).map((r) => ({ date: r.start_date, title: `Внесён · дог. ${r.contract_number ?? "—"}`, sub: r.customer?.full_name ?? "", amount: Number(r.deposit || 0), source: null })),
            ...returnedRows.filter((r) => Number(r.deposit || 0) > 0).map((r) => ({ date: r.returned_at, title: `Закрытие · дог. ${r.contract_number ?? "—"}`, sub: `${r.customer?.full_name ?? "—"} · ${r.bike ? `№${r.bike.serial_number ?? "—"} ${r.bike.model ?? ""}` : "—"} · возвращено ${fmtMoney(Number(r.deposit_returned || 0))} · удержано ${fmtMoney(Number(r.deposit || 0) - Number(r.deposit_returned || 0))}`, amount: Number(r.deposit || 0), source: null })),
          ],
          sales: (salesRows as any[]).flatMap((s) => paymentParts(s.payment_source, s.payment_splits, rowRevenue(s)).map((part) => ({
            date: s.created_at, title: s.product?.name ?? "—",
            sub: `${s.quantity} шт. × ${fmtMoney(Number(s.unit_price || 0))} · себест. ${fmtMoney(unitCostOf(s) * Number(s.quantity || 0))}`,
            amount: part.amount, source: s.payment_source ? part.source : null,
          }))),
          bikeSales: bikeSaleRows.map((r) => ({
            date: r.created_at, title: r.sale_bike?.name ?? "—", sub: `${r.quantity} шт. · себест. ${fmtMoney(unitCostOf(r) * Number(r.quantity || 0))}`,
            amount: Number(r.total || 0), source: null,
          })),
          repairs: repairsRows.flatMap((r) => paymentParts(r.payment_source, r.payment_splits, repairTotal(r)).map((part) => ({
            date: repairIncomeDate(r), title: `Ремонт ${r.repair_number ?? ""} · ${r.bike_label ?? ""}`,
            sub: `Работа ${fmtMoney(Number(r.labor_cost || 0))} · детали ${fmtMoney(Number(r.parts_cost || 0))}${Number(r.discount || 0) ? ` · скидка ${r.discount}%` : ""}`,
            amount: part.amount, source: r.payment_source ? part.source : null,
          }))),
          expenses: expenseRows.map((e) => ({
            date: e.spent_at, title: e.category?.trim() || "Без категории", sub: e.note ?? "", amount: Number(e.amount || 0), source: null,
          })),
        } as Record<string, DetailRow[]>,
      };
    },
    enabled: isOwner,
  });

  if (!isOwner) {
    return <p className="text-muted-foreground">Доступ только для владельца.</p>;
  }

  const fmtRange = () =>
    `${range.from.toLocaleDateString("ru-RU")} — ${range.to.toLocaleDateString("ru-RU")}`;

  const exportPDF = async () => {
    if (!data) return;
    let reportWindow: Window | null = null;
    try {
      // Open the fallback tab synchronously while the click is still user-initiated.
      // Some browsers block both downloads and window.open calls after async PDF generation.
      reportWindow = window.open("", "_blank");
      if (reportWindow) {
        reportWindow.opener = null;
        reportWindow.document.title = "Формирование отчёта";
        reportWindow.document.body.style.margin = "0";
        reportWindow.document.body.style.fontFamily = "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
        reportWindow.document.body.innerHTML =
          '<main style="min-height:100vh;display:grid;place-items:center;padding:24px;background:#f8fafc;color:#0f172a">' +
          '<div style="max-width:420px;text-align:center">' +
          '<h1 style="font-size:20px;margin:0 0 8px">Формируется отчёт</h1>' +
          '<p style="margin:0;color:#475569">PDF откроется здесь, когда будет готов.</p>' +
          '</div></main>';
      }
    } catch {
      reportWindow = null;
    }

    try {
      const [{ default: pdfMake }, pdfFonts] = await Promise.all([
        import("pdfmake/build/pdfmake"),
        import("pdfmake/build/vfs_fonts"),
      ]);
      const pm: any = pdfMake;
      const vfs =
        (pdfFonts as any)?.pdfMake?.vfs ??
        (pdfFonts as any)?.vfs ??
        (pdfFonts as any)?.default?.vfs ??
        (pdfFonts as any)?.default?.pdfMake?.vfs ??
        (pdfFonts as any)?.default ??
        (pdfFonts as any);
      if (!vfs || typeof vfs !== "object" || !Object.keys(vfs).length) {
        throw new Error("Не загрузились шрифты PDF");
      }
      if (typeof pm.addVirtualFileSystem === "function") {
        pm.addVirtualFileSystem(vfs);
      } else {
        pm.vfs = vfs;
      }
      pm.fonts = {
        Roboto: {
          normal: "Roboto-Regular.ttf",
          bold: "Roboto-Medium.ttf",
          italics: "Roboto-Italic.ttf",
          bolditalics: "Roboto-MediumItalic.ttf",
        },
      };

      const sectionHeader = (text: string) => ({ text, fontSize: 12, bold: true, fillColor: "#e8eef5", margin: [0, 0, 0, 0], colSpan: 2, alignment: "left" });
      const row = (k: string, v: string, bold = false, color?: string) => [
        { text: k, bold, color }, { text: v, bold, color, alignment: "right" },
      ];

      const doc: any = {
        info: { title: "Отчёт Велдос" },
        pageMargins: [32, 40, 32, 40],
        content: [
          { text: "Отчёт Велдос", fontSize: 18, bold: true, margin: [0, 0, 0, 4] },
          { text: `Охват: ${scopeLabel}`, fontSize: 10, color: "#555" },
          { text: `Период: ${presetLabel[preset]} (${fmtRange()})`, fontSize: 10, color: "#555" },
          { text: `Сформирован: ${new Date().toLocaleString("ru-RU")}`, fontSize: 10, color: "#555", margin: [0, 0, 0, 12] },

          {
            table: {
              widths: ["*", "auto"],
              body: [
                [sectionHeader("Аренда"), {}],
                row("Количество аренд", String(data.rentalsCount)),
                row("Выручка с аренды", fmtMoney(data.rentalsTotal)),
                row("Комиссия Яндекс Про (5%)", "− " + fmtMoney(data.rentalsYandexCommission)),
                row("Комиссия Qr (0.8%)", "− " + fmtMoney(data.rentalsQrCommission)),
                row("Комиссия банк. карта (2.3%)", "− " + fmtMoney(data.rentalsCardCommission)),
                row("Аренда после комиссий", fmtMoney(data.rentalsNet), true),
                row("Удержания за ущерб", fmtMoney(data.damageTotal)),
                row("Прочие расходы (доплата сверх залога)", fmtMoney(data.otherChargeTotal)),
                row("Комиссии с доплат при возврате (Яндекс Про, Карта, Qr)", "− " + fmtMoney(data.chargesCommission)),
                row("Прибыль с аренды", fmtMoney(data.rentalsNet + data.damageTotal + data.otherChargeTotal - data.chargesCommission), true),
              ],
            },
            layout: "lightHorizontalLines", fontSize: 10, margin: [0, 0, 0, 10],
          },

          {
            table: {
              widths: ["*", "auto"],
              body: [
                [sectionHeader("Залог (не учитывается в прибыли)"), {}],
                row("Действующий залог (текущие договоры)", fmtMoney(data.activeDepositTotal), true),
                row("Внесено за период", fmtMoney(data.depositIn)),
                row("Возвращено за период", fmtMoney(data.depositOut)),
                row("Удержано за период", fmtMoney(data.depositWithheld), true),
              ],
            },
            layout: "lightHorizontalLines", fontSize: 10, margin: [0, 0, 0, 10],
          },

          {
            table: {
              widths: ["*", "auto"],
              body: [
                [sectionHeader("Продажи"), {}],
                row("Продано единиц", String(data.itemsSold)),
                row("Количество продаж", String(data.salesCount)),
                row("Выручка с продаж", fmtMoney(data.salesTotal)),
                row("Себестоимость проданного", fmtMoney(data.salesCost)),
                row("Комиссии (Яндекс Про, Карта, Qr)", "− " + fmtMoney(data.salesCommission)),
                row("Прибыль с продаж", fmtMoney(data.salesProfit), true),
                row("Списано со склада (не учитывается в прибыли)", `${data.writtenOffQty} шт. · ${fmtMoney(data.writtenOffCost)}`),
              ],
            },
            layout: "lightHorizontalLines", fontSize: 10, margin: [0, 0, 0, 10],
          },


          {
            table: {
              widths: ["*", "auto"],
              body: [
                [sectionHeader("Продажа велосипедов"), {}],
                row("Продано велосипедов", String(data.bikeSaleItems)),
                row("Количество продаж", String(data.bikeSaleCount)),
                row("Выручка", fmtMoney(data.bikeSaleTotal)),
                row("Себестоимость", fmtMoney(data.bikeSaleCost)),
                row("Прибыль", fmtMoney(data.bikeSaleProfit), true),
              ],
            },
            layout: "lightHorizontalLines", fontSize: 10, margin: [0, 0, 0, 10],
          },

          {
            table: {
              widths: ["*", "auto"],
              body: [
                [sectionHeader("Склад"), {}],
                row("Новых товаров за период", String(data.intakeCount)),
                row("Поступление (себест.)", fmtMoney(data.intakeCost)),
                row("Стоимость остатков (себест.)", fmtMoney(data.stockValueCost)),
                row("Стоимость остатков (розница)", fmtMoney(data.stockValueRetail)),
              ],
            },
            layout: "lightHorizontalLines", fontSize: 10, margin: [0, 0, 0, 10],
          },

          {
            table: {
              widths: ["*", "auto"],
              body: [
                [sectionHeader("Ремонты"), {}],
                row("Количество ремонтов", String(data.repairsCount)),
                row("Выручка (итог с учётом скидок)", fmtMoney(data.repairsRevenue)),
                row("Себестоимость деталей со склада", fmtMoney(data.repairsParts)),
                row("Выплаты мастерам", fmtMoney(data.masterPayouts)),
                row("Комиссия Qr (0.8%)", "− " + fmtMoney(data.repairsQrCommission)),
                row("Комиссия банк. карта (2.3%)", "− " + fmtMoney(data.repairsCardCommission)),
                row("Прибыль с ремонтов", fmtMoney(data.repairsProfit), true),
              ],
            },
            layout: "lightHorizontalLines", fontSize: 10, margin: [0, 0, 0, 10],
          },

          {
            table: {
              widths: ["*", "auto"],
              body: [
                [sectionHeader("Приходы по форме оплаты (аренда + ремонты)"), {}],
                row("Qr", fmtMoney(data.incomeQR)),
                row("Карта", fmtMoney(data.incomeCard)),
                row("Наличные", fmtMoney(data.incomeCash)),
                row("Яндекс Про", fmtMoney(data.incomeYandex)),
                row("Безналичная оплата", fmtMoney(data.incomeBankTransfer)),
              ],
            },
            layout: "lightHorizontalLines", fontSize: 10, margin: [0, 0, 0, 10],
          },

          {
            table: {
              widths: ["*", "auto"],
              body: [
                [sectionHeader("Прочие расходы (касса)"), {}],
                row("Количество расходов", String(data.expensesCount)),
                ...(data.perExpense as any[]).map((e) => row(e.name, fmtMoney(e.amount))),
                row("Итого расходов", "− " + fmtMoney(data.expensesTotal), true),
              ],
            },
            layout: "lightHorizontalLines", fontSize: 10, margin: [0, 0, 0, 10],
          },

          {
            table: {
              widths: ["*", "auto"],
              body: [
                [sectionHeader("Итого"), {}],
                row("Прибыль с аренды (с учётом комиссий, ущерба и прочих расходов)", fmtMoney(data.rentalsNet + data.damageTotal + data.otherChargeTotal - data.chargesCommission)),
                row("Прибыль с продаж", fmtMoney(data.salesProfit)),
                row("Прибыль с продажи велосипедов", fmtMoney(data.bikeSaleProfit)),
                row("Прибыль с ремонтов", fmtMoney(data.repairsProfit)),
                row("Прочие расходы (касса)", "− " + fmtMoney(data.expensesTotal)),
                row("ОБЩАЯ ПРИБЫЛЬ", fmtMoney(data.totalProfit), true, "#0a7d2c"),
              ],
            },
            layout: "lightHorizontalLines", fontSize: 11, margin: [0, 0, 0, 10],
          },

          { text: "Продажи по товарам", fontSize: 13, bold: true, margin: [0, 16, 0, 6] },
          data.perProduct.length
            ? {
                table: {
                  widths: ["*", "auto", "auto", "auto", "auto"],
                  body: [
                    [
                      { text: "Товар", bold: true, fillColor: "#f0f0f0" },
                      { text: "Кол-во", bold: true, fillColor: "#f0f0f0" },
                      { text: "Выручка", bold: true, fillColor: "#f0f0f0" },
                      { text: "Себестоимость", bold: true, fillColor: "#f0f0f0" },
                      { text: "Прибыль", bold: true, fillColor: "#f0f0f0" },
                    ],
                    ...data.perProduct.map((p) => [
                      p.name, String(p.qty), fmtMoney(p.revenue), fmtMoney(p.cost), fmtMoney(p.revenue - p.cost),
                    ]),
                  ],
                },
                layout: "lightHorizontalLines",
                fontSize: 9,
              }
            : { text: "За выбранный период продаж не было.", italics: true, color: "#888", fontSize: 10 },

          { text: "Продажа велосипедов", fontSize: 13, bold: true, margin: [0, 16, 0, 6] },
          data.perBikeSale.length
            ? {
                table: {
                  widths: ["*", "auto", "auto", "auto", "auto"],
                  body: [
                    [
                      { text: "Велосипед", bold: true, fillColor: "#f0f0f0" },
                      { text: "Кол-во", bold: true, fillColor: "#f0f0f0" },
                      { text: "Выручка", bold: true, fillColor: "#f0f0f0" },
                      { text: "Себестоимость", bold: true, fillColor: "#f0f0f0" },
                      { text: "Прибыль", bold: true, fillColor: "#f0f0f0" },
                    ],
                    ...data.perBikeSale.map((p: any) => [
                      p.name, String(p.qty), fmtMoney(p.revenue), fmtMoney(p.cost), fmtMoney(p.revenue - p.cost),
                    ]),
                  ],
                },
                layout: "lightHorizontalLines",
                fontSize: 9,
              }
            : { text: "За выбранный период велосипеды не продавались.", italics: true, color: "#888", fontSize: 10 },


          { text: "Остатки на складе", fontSize: 13, bold: true, margin: [0, 16, 0, 6] },
          {
            table: {
              widths: ["*", "auto", "auto", "auto"],
              body: [
                [
                  { text: "Товар", bold: true, fillColor: "#f0f0f0" },
                  { text: "Артикул", bold: true, fillColor: "#f0f0f0" },
                  { text: "Остаток", bold: true, fillColor: "#f0f0f0" },
                  { text: "Цена", bold: true, fillColor: "#f0f0f0" },
                ],
                ...(data.products as any[]).map((p) => [
                  p.name, p.sku ?? "—", String(p.stock), fmtMoney(p.price),
                ]),
              ],
            },
            layout: "lightHorizontalLines",
            fontSize: 9,
          },
        ],
        defaultStyle: { font: "Roboto" },
      };

      const filename = `otchet_${preset}_${new Date().toISOString().slice(0, 10)}.pdf`;
      const pdfDoc = (pdfMake as any).createPdf(doc);

      const getPdfBlob = () =>
        new Promise<Blob>((resolve, reject) => {
          let settled = false;
          const finish = (blob: Blob) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (!(blob instanceof Blob) || blob.size === 0) {
              reject(new Error("empty-pdf"));
              return;
            }
            resolve(blob);
          };
          const fail = (err: unknown) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(err);
          };
          const timer = setTimeout(() => fail(new Error("timeout")), 20000);
          try {
            const maybePromise = pdfDoc.getBlob((blob: Blob) => finish(blob));
            if (maybePromise && typeof maybePromise.then === "function") {
              maybePromise.then(finish, fail);
            }
          } catch (err) {
            fail(err);
          }
        });

      const blob = await getPdfBlob();
      const url = URL.createObjectURL(blob);

      const clickDownloadLink = (targetDocument: Document) => {
        const a = targetDocument.createElement("a");
        a.href = url;
        a.download = filename;
        a.rel = "noopener";
        a.textContent = "Скачать отчёт";
        a.style.display = "none";
        targetDocument.body.appendChild(a);
        a.click();
        a.remove();
      };

      clickDownloadLink(document);

      if (reportWindow && !reportWindow.closed) {
        reportWindow.document.title = "Отчёт готов";
        reportWindow.document.body.style.margin = "0";
        reportWindow.document.body.style.fontFamily = "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
        reportWindow.document.body.innerHTML =
          '<main style="min-height:100vh;display:grid;place-items:center;padding:24px;background:#f8fafc;color:#0f172a">' +
          '<div style="max-width:460px;text-align:center">' +
          '<h1 style="font-size:22px;margin:0 0 10px">Отчёт готов</h1>' +
          '<p style="margin:0 0 18px;color:#475569">Если скачивание не началось автоматически, нажмите кнопку ниже.</p>' +
          '<a id="download-report" style="display:inline-flex;align-items:center;justify-content:center;padding:12px 18px;border-radius:8px;background:#0f172a;color:white;text-decoration:none;font-weight:600" download="' +
          filename.replace(/"/g, "") +
          '">Скачать PDF</a>' +
          '<p style="margin:14px 0 0;color:#64748b;font-size:13px">После скачивания эту вкладку можно закрыть.</p>' +
          '</div></main>';
        const fallbackLink = reportWindow.document.getElementById("download-report") as HTMLAnchorElement | null;
        if (fallbackLink) {
          fallbackLink.href = url;
          fallbackLink.click();
        } else {
          clickDownloadLink(reportWindow.document);
        }
        toast.success("Отчёт сформирован, скачивание запущено");
      } else {
        const opened = window.open(url, "_blank", "noopener,noreferrer");
        if (opened) {
          toast.success("Отчёт открыт в новой вкладке");
        } else {
          toast.success("Отчёт сформирован. Если файл не появился, разрешите всплывающие окна и повторите экспорт.");
        }
      }

      // Keep the blob URL alive long enough for slower browsers/mobile viewers to load it.
      setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);

    } catch (e: any) {
      if (reportWindow && !reportWindow.closed) {
        try {
          reportWindow.document.body.innerHTML =
            '<main style="min-height:100vh;display:grid;place-items:center;padding:24px;background:#fef2f2;color:#7f1d1d">' +
            '<div style="max-width:420px;text-align:center">' +
            '<h1 style="font-size:20px;margin:0 0 8px">Не удалось сформировать отчёт</h1>' +
            '<p style="margin:0;color:#991b1b">Закройте вкладку и попробуйте ещё раз.</p>' +
            '</div></main>';
        } catch {
          reportWindow.close();
        }
      }
      toast.error(e.message ?? "Не удалось сформировать PDF");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Отчёты</h1>
        <p className="text-muted-foreground mt-1">Сводка продаж, аренд и остатков с экспортом в PDF</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><FileText className="h-4 w-4" /> Параметры отчёта</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-4 items-end">
            <div className="space-y-2 w-64">
              <Label>Охват</Label>
              <Select value={scope} onValueChange={handleScopeChange}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Все города и пункты</SelectItem>
                  {cities.map((c) => (
                    <SelectItem key={`city-${c.id}`} value={`city:${c.id}`}>Город: {c.name}</SelectItem>
                  ))}
                  {locations.map((l) => {
                    const c = cities.find((x) => x.id === l.city_id);
                    return <SelectItem key={`loc-${l.id}`} value={`loc:${l.id}`}>{c?.name} · {l.name}</SelectItem>;
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 w-48">
              <Label>Период</Label>
              <Select value={preset} onValueChange={(v) => setPreset(v as Preset)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(["day", "week", "month", "year", "all", "custom"] as Preset[]).map((p) => (
                    <SelectItem key={p} value={p}>{presetLabel[p]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {preset === "custom" && (
              <>
                <div className="space-y-2">
                  <Label>С</Label>
                  <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>По</Label>
                  <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
              </>
            )}
            <Button onClick={exportPDF} disabled={!data || isLoading}>
              <Download className="h-4 w-4 mr-2" /> Скачать PDF
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Охват: {scopeLabel} · Диапазон: {fmtRange()}</p>
        </CardContent>
      </Card>

      <DetailsDialog k={detailKey} rows={(data as any)?.details?.[detailKey ?? ""] ?? []} onClose={() => setDetailKey(null)} />
      {data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <BlockCard title="Аренда" accent="primary" onDetails={() => setDetailKey("rent")}>
            <Line label="Количество аренд" value={String(data.rentalsCount)} />
            <Line label="Выручка с аренды" value={fmtMoney(data.rentalsTotal)} />
            <Line label="Комиссия Яндекс Про (5%)" value={"− " + fmtMoney(data.rentalsYandexCommission)} muted />
            <Line label="Комиссия Qr (0.8%)" value={"− " + fmtMoney(data.rentalsQrCommission)} muted />
            <Line label="Комиссия банк. карта (2.3%)" value={"− " + fmtMoney(data.rentalsCardCommission)} muted />
            <Line label="Аренда после комиссий" value={fmtMoney(data.rentalsNet)} />
            <Line label="Удержания за ущерб" value={fmtMoney(data.damageTotal)} />
            <button type="button" className="text-xs text-primary underline" onClick={() => setDetailKey("charges")}>Подробнее об удержаниях</button>
            <Line label="Прочие расходы" value={fmtMoney(data.otherChargeTotal)} />
            <Line label="Комиссии с доплат при возврате (Яндекс Про, Карта, Qr)" value={"− " + fmtMoney(data.chargesCommission)} muted />
            <Line label="Прибыль с аренды" value={fmtMoney(data.rentalsNet + data.damageTotal + data.otherChargeTotal - data.chargesCommission)} bold />
          </BlockCard>

          <BlockCard title="Залог" subtitle="не учитывается в общей сумме" accent="muted" onDetails={() => setDetailKey("deposits")}>
            <Line label="Действующий залог (текущие договоры)" value={fmtMoney(data.activeDepositTotal)} bold />
            <div className="text-xs text-muted-foreground pt-2">Внесено — по договорам периода, возвраты — по дате закрытия:</div>
            <Line label="Внесено за период" value={fmtMoney(data.depositIn)} />
            <Line label="Возвращено за период" value={fmtMoney(data.depositOut)} />
            <Line label="Удержано за период" value={fmtMoney(data.depositWithheld)} bold />
          </BlockCard>

          <BlockCard title="Продажи" onDetails={() => setDetailKey("sales")}>
            <Line label="Продано единиц" value={String(data.itemsSold)} />
            <Line label="Количество продаж" value={String(data.salesCount)} />
            <Line label="Выручка" value={fmtMoney(data.salesTotal)} />
            <Line label="Себестоимость проданного" value={fmtMoney(data.salesCost)} muted />
            <Line label="Комиссии (Яндекс Про, Карта, Qr)" value={"− " + fmtMoney(data.salesCommission)} muted />
            <Line label="Прибыль с продаж" value={fmtMoney(data.salesProfit)} bold />
            <Line label="Списано со склада (не учитывается в прибыли)" value={`${data.writtenOffQty} шт. · ${fmtMoney(data.writtenOffCost)}`} muted />
          </BlockCard>

          <BlockCard title="Продажа велосипедов" accent="primary" onDetails={() => setDetailKey("bikeSales")}>
            <Line label="Продано велосипедов" value={String(data.bikeSaleItems)} />
            <Line label="Количество продаж" value={String(data.bikeSaleCount)} />
            <Line label="Выручка" value={fmtMoney(data.bikeSaleTotal)} />
            <Line label="Себестоимость" value={fmtMoney(data.bikeSaleCost)} muted />
            <Line label="Прибыль" value={fmtMoney(data.bikeSaleProfit)} bold />
            {data.perBikeSale.length > 0 && (
              <div className="pt-2 text-xs text-muted-foreground space-y-1 border-t mt-2">
                {data.perBikeSale.map((b: any) => (
                  <div key={b.name} className="flex justify-between">
                    <span>{b.name} · {b.qty} шт.</span>
                    <span>{fmtMoney(b.revenue)}</span>
                  </div>
                ))}
              </div>
            )}
          </BlockCard>


          <BlockCard title="Склад">
            <Line label="Новых товаров за период" value={String(data.intakeCount)} />
            <Line label="Поступление (себест.)" value={fmtMoney(data.intakeCost)} />
            <Line label="Стоимость остатков (себест.)" value={fmtMoney(data.stockValueCost)} muted />
            <Line label="Стоимость остатков (розница)" value={fmtMoney(data.stockValueRetail)} muted />
          </BlockCard>

          <BlockCard title="Ремонты" onDetails={() => setDetailKey("repairs")}>
            <Line label="Количество ремонтов" value={String(data.repairsCount)} />
            <Line label="Выручка (итог с учётом скидок)" value={fmtMoney(data.repairsRevenue)} />
            <Line label="Себестоимость деталей со склада" value={fmtMoney(data.repairsParts)} muted />
            <Line label="Выплаты мастерам" value={fmtMoney(data.masterPayouts)} muted />
            <Line label="Комиссия Qr (0.8%)" value={"− " + fmtMoney(data.repairsQrCommission)} muted />
            <Line label="Комиссия банк. карта (2.3%)" value={"− " + fmtMoney(data.repairsCardCommission)} muted />
            <Line label="Прибыль с ремонтов" value={fmtMoney(data.repairsProfit)} bold />
          </BlockCard>

          <BlockCard title="Приходы по форме оплаты" subtitle="аренда + ремонты" accent="primary">
            <Line label="Qr" value={fmtMoney(data.incomeQR)} />
            <Line label="Карта" value={fmtMoney(data.incomeCard)} />
            <Line label="Наличные" value={fmtMoney(data.incomeCash)} />
            <Line label="Яндекс Про" value={fmtMoney(data.incomeYandex)} muted />
            <Line label="Безналичная оплата" value={fmtMoney(data.incomeBankTransfer)} muted />
          </BlockCard>

          <BlockCard title="Прочие расходы" subtitle="траты из кассы" onDetails={() => setDetailKey("expenses")}>
            <Line label="Количество расходов" value={String(data.expensesCount)} />
            {(data.perExpense as any[]).map((e) => (
              <Line key={e.name} label={e.name} value={fmtMoney(e.amount)} muted />
            ))}
            <Line label="Итого расходов" value={"− " + fmtMoney(data.expensesTotal)} bold />
          </BlockCard>

          <BlockCard title="Итого" accent="success">
            <Line label="Прибыль с аренды" value={fmtMoney(data.rentalsNet + data.damageTotal + data.otherChargeTotal - data.chargesCommission)} />
            <Line label="Прибыль с продаж" value={fmtMoney(data.salesProfit)} />
            <Line label="Прибыль с продажи велосипедов" value={fmtMoney(data.bikeSaleProfit)} />
            <Line label="Прибыль с ремонтов" value={fmtMoney(data.repairsProfit)} />
            <Line label="Прочие расходы" value={"− " + fmtMoney(data.expensesTotal)} muted />
            <Line label="Общая прибыль" value={fmtMoney(data.totalProfit)} bold highlight />
          </BlockCard>
        </div>
      )}
    </div>
  );
}

function BlockCard({
  title, subtitle, accent, children, onDetails,
}: { title: string; subtitle?: string; accent?: "primary" | "muted" | "success"; children: ReactNode; onDetails?: () => void }) {
  const headerClass =
    accent === "success" ? "border-l-4 border-green-600" :
    accent === "primary" ? "border-l-4 border-primary" :
    accent === "muted" ? "border-l-4 border-muted-foreground/40" :
    "border-l-4 border-border";
  return (
    <Card className={headerClass}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-baseline gap-2">
          {title}
          {subtitle && <span className="text-xs font-normal text-muted-foreground">· {subtitle}</span>}
          {onDetails && <Button type="button" variant="outline" size="sm" className="ml-auto h-7" onClick={onDetails}>Подробнее</Button>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1.5 text-sm">{children}</CardContent>
    </Card>
  );
}

function Line({ label, value, bold, muted, highlight }: { label: string; value: string; bold?: boolean; muted?: boolean; highlight?: boolean }) {
  return (
    <div className="flex justify-between items-baseline gap-3 border-b border-dashed border-border/60 pb-1 last:border-0">
      <span className={muted ? "text-muted-foreground" : ""}>{label}</span>
      <span className={`${bold ? "font-semibold" : ""} ${highlight ? "text-green-600 text-lg" : ""}`}>{value}</span>
    </div>
  );
}
