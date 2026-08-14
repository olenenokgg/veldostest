import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fmtMoney } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { useLocationCtx } from "@/lib/location-context";
import { Download, FileText } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/reports")({
  component: () => <AppShell><ReportsPage /></AppShell>,
});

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
  const { cities, locations } = useLocationCtx();
  const [preset, setPreset] = useState<Preset>("month");
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");
  // scope: "all" | city:<id> | loc:<id>
  const [scope, setScope] = useState<string>("all");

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
            itemsSold: 0, salesTotal: 0, salesCost: 0, salesProfit: 0,
            rentalsTotal: 0, damageTotal: 0, otherChargeTotal: 0, depositIn: 0, depositOut: 0, depositWithheld: 0, activeDepositTotal: 0,
            yandexCommission: 0, qrCommission: 0,
            rentalsYandexCommission: 0, rentalsQrCommission: 0,
            repairsYandexCommission: 0, repairsQrCommission: 0,
            salesYandexCommission: 0, salesQrCommission: 0,
            bikeSalesYandexCommission: 0, bikeSalesQrCommission: 0,
            rentalsNet: 0,
            repairsRevenue: 0, repairsParts: 0, masterPayouts: 0, repairsProfit: 0,
            stockValueCost: 0, stockValueRetail: 0, intakeCost: 0, intakeCount: 0,
            totalProfit: 0, incomeQR: 0, incomeCash: 0, incomeYandex: 0,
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
        .select("id,quantity,unit_price,unit_cost,total,created_at,product_id,payment_source,product:products(name,cost,location_id)")
        .gte("created_at", fromIso).lte("created_at", toIso);
      const rentalsQ = supabase.from("rentals")
        .select("id,amount_paid,deposit,deposit_returned,damage_charge,other_charge,payment_source,created_at,returned_at,status,bike_id,archived")
        .gte("created_at", fromIso).lte("created_at", toIso);
      const returnedQ = supabase.from("rentals")
        .select("id,deposit,deposit_returned,returned_at,bike_id")
        .not("returned_at", "is", null)
        .gte("returned_at", fromIso).lte("returned_at", toIso);
      const repairsQ = (supabase.from("repairs") as any)
        .select("id,parts_cost,labor_cost,parts_qty,payment_source,created_at,completed_at,status,master_id,bike_id,product:products(name,cost)")
        .in("status", ["completed", "paid_out"])
        .gte("completed_at", fromIso).lte("completed_at", toIso);
      const productsQ = (supabase.from("products") as any).select("id,name,sku,stock,price,cost,location_id,created_at").order("name");
      const bikeSalesQ = (supabase.from("sale_bike_sales") as any)
        .select("id,quantity,unit_price,unit_cost,total,created_at,payment_source,sale_bike_id,sale_bike:sale_bikes(name,cost,location_id)")
        .gte("created_at", fromIso).lte("created_at", toIso);

      if (productIds !== null) {
        salesQ.in("product_id", productIds);
        productsQ.in("location_id", locFilter!);
      }
      if (bikeIds !== null) {
        rentalsQ.in("bike_id", bikeIds);
        returnedQ.in("bike_id", bikeIds);
        repairsQ.in("bike_id", bikeIds);
      }
      if (saleBikeIds !== null) {
        bikeSalesQ.in("sale_bike_id", saleBikeIds);
      }

      const activeDepQ = supabase.from("rentals").select("deposit,bike_id")
        .in("status", ["active", "pending", "overdue"]).eq("archived", false);
      if (bikeIds !== null) activeDepQ.in("bike_id", bikeIds);

      const [sales, rentals, returnedRes, repairs, products, activeDep, bikeSales] = await Promise.all([salesQ, rentalsQ, returnedQ, repairsQ, productsQ, activeDepQ, bikeSalesQ]);

      const unitCostOf = (r: any) =>
        r.unit_cost != null ? Number(r.unit_cost) : Number(r.product?.cost ?? r.sale_bike?.cost ?? 0);

      const salesRows = sales.data ?? [];
      const salesTotal = salesRows.reduce((s, r: any) => s + Number(r.total || 0), 0);
      const salesCost = salesRows.reduce((s, r: any) => s + unitCostOf(r) * Number(r.quantity || 0), 0);

      const rentalsRows = rentals.data ?? [];
      const rentalsTotal = rentalsRows.reduce((s, r: any) => s + Number(r.amount_paid || 0), 0);
      const damageTotal = rentalsRows.reduce((s, r: any) => s + Number(r.damage_charge || 0), 0);
      const otherChargeTotal = rentalsRows.reduce((s, r: any) => s + Number(r.other_charge || 0), 0);
      const depositIn = rentalsRows.reduce((s, r: any) => s + Number(r.deposit || 0), 0);

      const returnedRows = (returnedRes.data ?? []) as any[];
      const depositOut = returnedRows.reduce((s, r: any) => s + Number(r.deposit_returned || 0), 0);
      const depositWithheld = returnedRows.reduce(
        (s, r: any) => s + (Number(r.deposit || 0) - Number(r.deposit_returned || 0)), 0);
      const activeDepositTotal = (activeDep.data ?? []).reduce((s, r: any) => s + Number(r.deposit || 0), 0);

      const repairsRows = (repairs.data ?? []) as any[];
      const repairsRevenue = repairsRows.reduce((s: number, r: any) => s + Number(r.labor_cost || 0) + Number(r.parts_cost || 0), 0);
      const repairsParts = repairsRows.reduce((s: number, r: any) => s + Number(r.product?.cost || 0) * Number(r.parts_qty || 0), 0);

      const masterIds = Array.from(new Set(repairsRows.map((r: any) => r.master_id).filter(Boolean))) as string[];
      let percentMap: Record<string, number> = {};
      if (masterIds.length) {
        const { data: profs } = await supabase.from("profiles").select("id,master_percent").in("id", masterIds);
        percentMap = Object.fromEntries((profs ?? []).map((p: any) => [p.id, Number(p.master_percent || 0)]));
      }
      const masterPayouts = repairsRows.reduce(
        (s: number, r: any) => s + Number(r.labor_cost || 0) * (percentMap[r.master_id] ?? 0) / 100, 0
      );

      // Комиссии: Яндекс.Про — 5%, QR — 0.8%
      const yandexProCommissionRate = 0.05;
      const qrCommissionRate = 0.008;

      const rentalsByPS = (src: string) =>
        rentalsRows.reduce((s: number, r: any) => s + (r.payment_source === src ? Number(r.amount_paid || 0) : 0), 0);
      const repairsByPS = (src: string) =>
        repairsRows.reduce((s: number, r: any) =>
          s + (r.payment_source === src ? (Number(r.labor_cost || 0) + Number(r.parts_cost || 0)) : 0), 0);
      const salesByPS = (src: string) =>
        salesRows.reduce((s: number, r: any) => s + (r.payment_source === src ? Number(r.total || 0) : 0), 0);
      
      const bikeSaleRows = (bikeSales.data ?? []) as any[];
      const bikeSalesByPS = (src: string) =>
        bikeSaleRows.reduce((s: number, r: any) => s + (r.payment_source === src ? Number(r.total || 0) : 0), 0);

      const rentalsYandexCommission = rentalsByPS("yandex_pro") * yandexProCommissionRate;
      const rentalsQrCommission = rentalsByPS("qr") * qrCommissionRate;
      const repairsYandexCommission = repairsByPS("yandex_pro") * yandexProCommissionRate;
      const repairsQrCommission = repairsByPS("qr") * qrCommissionRate;
      const salesYandexCommission = salesByPS("yandex_pro") * yandexProCommissionRate;
      const salesQrCommission = salesByPS("qr") * qrCommissionRate;
      const bikeSalesYandexCommission = bikeSalesByPS("yandex_pro") * yandexProCommissionRate;
      const bikeSalesQrCommission = bikeSalesByPS("qr") * qrCommissionRate;

      const yandexCommission = rentalsYandexCommission + repairsYandexCommission + salesYandexCommission + bikeSalesYandexCommission;
      const qrCommission = rentalsQrCommission + repairsQrCommission + salesQrCommission + bikeSalesQrCommission;

      const rentalsNet = rentalsTotal - rentalsYandexCommission - rentalsQrCommission;
      const repairsProfit = repairsRevenue - repairsParts - masterPayouts - repairsYandexCommission - repairsQrCommission;
      const salesProfit = salesTotal - salesCost - salesYandexCommission - salesQrCommission;

      const bikeSaleTotal = bikeSaleRows.reduce((s, r) => s + Number(r.total || 0), 0);
      const bikeSaleCost = bikeSaleRows.reduce((s, r) => s + unitCostOf(r) * Number(r.quantity || 0), 0);
      const bikeSaleProfit = bikeSaleTotal - bikeSaleCost - bikeSalesYandexCommission - bikeSalesQrCommission;

      const incomeQR = rentalsByPS("qr") + repairsByPS("qr") + salesByPS("qr") + bikeSalesByPS("qr");
      const incomeCash = rentalsByPS("cash") + repairsByPS("cash") + salesByPS("cash") + bikeSalesByPS("cash");
      const incomeYandex = rentalsByPS("yandex_pro") + repairsByPS("yandex_pro") + salesByPS("yandex_pro") + bikeSalesByPS("yandex_pro");

      const perProduct: Record<string, { name: string; qty: number; revenue: number; cost: number }> = {};
      for (const s of salesRows as any[]) {
        const name = s.product?.name ?? "—";
        if (!perProduct[name]) perProduct[name] = { name, qty: 0, revenue: 0, cost: 0 };
        perProduct[name].qty += Number(s.quantity || 0);
        perProduct[name].revenue += Number(s.total || 0);
        perProduct[name].cost += unitCostOf(s) * Number(s.quantity || 0);
      }

      const productsRows = (products.data ?? []) as any[];
      const stockValueCost = productsRows.reduce((s, p) => s + Number(p.cost || 0) * Number(p.stock || 0), 0);
      const stockValueRetail = productsRows.reduce((s, p) => s + Number(p.price || 0) * Number(p.stock || 0), 0);
      const newProductsInPeriod = productsRows.filter((p) => {
        const t = new Date(p.created_at).getTime();
        return t >= range.from.getTime() && t <= range.to.getTime();
      });
      const intakeCost = newProductsInPeriod.reduce((s, p) => s + Number(p.cost || 0) * Number(p.stock || 0), 0);

      const perBikeSaleMap: Record<string, { name: string; qty: number; revenue: number; cost: number }> = {};
      for (const r of bikeSaleRows) {
        const name = r.sale_bike?.name ?? "—";
        if (!perBikeSaleMap[name]) perBikeSaleMap[name] = { name, qty: 0, revenue: 0, cost: 0 };
        perBikeSaleMap[name].qty += Number(r.quantity || 0);
        perBikeSaleMap[name].revenue += Number(r.total || 0);
        perBikeSaleMap[name].cost += unitCostOf(r) * Number(r.quantity || 0);
      }

      const totalProfit = salesProfit + rentalsNet + damageTotal + otherChargeTotal + repairsProfit + bikeSaleProfit;

      return {
        itemsSold: salesRows.reduce((s, r: any) => s + Number(r.quantity || 0), 0),
        salesTotal, salesCost, salesProfit,
        rentalsTotal, damageTotal, otherChargeTotal, depositIn, depositOut, depositWithheld, activeDepositTotal,
        yandexCommission, qrCommission,
        rentalsYandexCommission, rentalsQrCommission,
        repairsYandexCommission, repairsQrCommission,
        salesYandexCommission, salesQrCommission,
        bikeSalesYandexCommission, bikeSalesQrCommission,
        rentalsNet,
        repairsRevenue, repairsParts, masterPayouts, repairsProfit,
        stockValueCost, stockValueRetail, intakeCost, intakeCount: newProductsInPeriod.length,
        totalProfit, incomeQR, incomeCash, incomeYandex,
        perProduct: Object.values(perProduct),
        products: productsRows,
        salesCount: salesRows.length,
        rentalsCount: rentalsRows.length,
        repairsCount: repairsRows.length,
        bikeSaleItems: bikeSaleRows.reduce((s, r) => s + Number(r.quantity || 0), 0),
        bikeSaleTotal, bikeSaleCost, bikeSaleProfit,
        bikeSaleCount: bikeSaleRows.length,
        perBikeSale: Object.values(perBikeSaleMap),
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
        (pdfFonts as any)?.pdfMake?.default?.vfs ??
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

      const sectionHeader = (text: string) => ({ text, fontSize: 12, bold: true, fillColor: "#e8eef5", margin: [0, 10, 0, 0], colSpan: 2, alignment: "left" });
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
                row("Выручка (грязная)", fmtMoney(data.rentalsTotal)),
                row("Комиссия Яндекс.Про (5%)", "− " + fmtMoney(data.rentalsYandexCommission)),
                row("Комиссия QR (0.8%)", "− " + fmtMoney(data.rentalsQrCommission)),
                row("Выручка за вычетом комиссий", fmtMoney(data.rentalsNet), true),
                row("Ущерб (удержано)", fmtMoney(data.damageTotal)),
                row("Доп. сборы", fmtMoney(data.otherChargeTotal)),

                [sectionHeader("Ремонты"), {}],
                row("Количество ремонтов", String(data.repairsCount)),
                row("Выручка (работа + запчасти)", fmtMoney(data.repairsRevenue)),
                row("Себестоимость запчастей", "− " + fmtMoney(data.repairsParts)),
                row("Выплата мастерам", "− " + fmtMoney(data.masterPayouts)),
                row("Комиссия QR (0.8%)", "− " + fmtMoney(data.repairsQrCommission)),
                row("Прибыль с ремонтов", fmtMoney(data.repairsProfit), true),

                [sectionHeader("Продажи (склад)"), {}],
                row("Продано товаров", String(data.itemsSold)),
                row("Выручка", fmtMoney(data.salesTotal)),
                row("Себестоимость", "− " + fmtMoney(data.salesCost)),
                row("Комиссия Яндекс.Про (5%)", "− " + fmtMoney(data.salesYandexCommission)),
                row("Комиссия QR (0.8%)", "− " + fmtMoney(data.salesQrCommission)),
                row("Прибыль с продаж", fmtMoney(data.salesProfit), true),

                [sectionHeader("Продажа велосипедов"), {}],
                row("Продано велосипедов", String(data.bikeSaleCount)),
                row("Выручка", fmtMoney(data.bikeSaleTotal)),
                row("Себестоимость", "− " + fmtMoney(data.bikeSaleCost)),
                row("Комиссия Яндекс.Про (5%)", "− " + fmtMoney(data.bikeSalesYandexCommission)),
                row("Комиссия QR (0.8%)", "− " + fmtMoney(data.bikeSalesQrCommission)),
                row("Прибыль с продажи велосипедов", fmtMoney(data.bikeSaleProfit), true),

                [sectionHeader("ИТОГО"), {}],
                row("Общая чистая прибыль", fmtMoney(data.totalProfit), true),
                row("Из них QR", fmtMoney(data.incomeQR)),
                row("Из них Наличные", fmtMoney(data.incomeCash)),
                row("Из них Яндекс", fmtMoney(data.incomeYandex)),

                [sectionHeader("Залоги"), {}],
                row("Внесено залогов в периоде", fmtMoney(data.depositIn)),
                row("Возвращено в периоде", fmtMoney(data.depositOut)),
                row("Удержано в периоде", fmtMoney(data.depositWithheld)),
                row("Сейчас на руках (активные)", fmtMoney(data.activeDepositTotal)),
              ]
            },
            layout: "lightHorizontalLines"
          }
        ]
      };

      if (reportWindow) {
        pm.createPdf(doc).open({}, reportWindow);
      } else {
        pm.createPdf(doc).download(`report_${preset}_${new Date().getTime()}.pdf`);
      }
    } catch (err: any) {
      toast.error("Ошибка PDF: " + err.message);
      if (reportWindow) reportWindow.close();
    }
  };

  if (isLoading) return <p className="p-8 text-center text-muted-foreground">Загрузка данных...</p>;
  if (!data) return <p className="p-8 text-center text-muted-foreground">Нет данных за выбранный период.</p>;

  const Line = ({ label, value, bold, muted }: { label: string; value: string; bold?: boolean; muted?: boolean }) => (
    <div className={`flex justify-between py-1 ${bold ? "font-bold text-lg pt-3 border-t mt-2" : "text-sm"} ${muted ? "text-muted-foreground" : ""}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold">Отчёты</h1>
          <p className="text-muted-foreground mt-1">Аналитика выручки и прибыли</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => window.print()}><FileText className="h-4 w-4 mr-2" /> Печать</Button>
          <Button onClick={exportPDF}><Download className="h-4 w-4 mr-2" /> PDF</Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 bg-muted/30 p-4 rounded-lg border">
        <div className="space-y-2">
          <Label>Период</Label>
          <Select value={preset} onValueChange={(v: any) => setPreset(v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(presetLabel).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {preset === "custom" && (
          <>
            <div className="space-y-2"><Label>От</Label><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
            <div className="space-y-2"><Label>До</Label><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          </>
        )}
        <div className="space-y-2">
          <Label>Охват</Label>
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Все города и пункты</SelectItem>
              {cities.map(c => (
                <SelectItem key={c.id} value={`city:${c.id}`}>Город: {c.name}</SelectItem>
              ))}
              {locations.map(l => (
                <SelectItem key={l.id} value={`loc:${l.id}`}>Пункт: {l.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Аренда</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            <Line label="Количество аренд" value={String(data.rentalsCount)} />
            <Line label="Выручка (грязная)" value={fmtMoney(data.rentalsTotal)} />
            <Line label="Комиссия Яндекс.Про (5%)" value={"− " + fmtMoney(data.rentalsYandexCommission)} muted />
            <Line label="Комиссия QR (0.8%)" value={"− " + fmtMoney(data.rentalsQrCommission)} muted />
            <Line label="Выручка нетто" value={fmtMoney(data.rentalsNet)} bold />
            <Line label="Ущерб (удержано)" value={fmtMoney(data.damageTotal)} />
            <Line label="Доп. сборы" value={fmtMoney(data.otherChargeTotal)} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Ремонты</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            <Line label="Количество ремонтов" value={String(data.repairsCount)} />
            <Line label="Выручка" value={fmtMoney(data.repairsRevenue)} />
            <Line label="Себестоимость запчастей" value={"− " + fmtMoney(data.repairsParts)} muted />
            <Line label="Выплата мастерам" value={"− " + fmtMoney(data.masterPayouts)} muted />
            <Line label="Комиссия QR (0.8%)" value={"− " + fmtMoney(data.repairsQrCommission)} muted />
            <Line label="Прибыль" value={fmtMoney(data.repairsProfit)} bold />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Продажи и итоги</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            <Line label="Прибыль с товаров" value={fmtMoney(data.salesProfit)} />
            <Line label="Прибыль с велосипедов" value={fmtMoney(data.bikeSaleProfit)} />
            <Line label="Комиссия Яндекс.Про (5%)" value={"− " + fmtMoney(data.salesYandexCommission + data.bikeSalesYandexCommission)} muted />
            <Line label="Комиссия QR (0.8%)" value={"− " + fmtMoney(data.salesQrCommission + data.bikeSalesQrCommission)} muted />
            <Line label="Чистая прибыль" value={fmtMoney(data.totalProfit)} bold />
            <Line label="QR" value={fmtMoney(data.incomeQR)} />
            <Line label="Наличные" value={fmtMoney(data.incomeCash)} />
            <Line label="Яндекс" value={fmtMoney(data.incomeYandex)} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Движение залогов</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            <Line label="Внесено залогов" value={fmtMoney(data.depositIn)} />
            <Line label="Возвращено" value={fmtMoney(data.depositOut)} />
            <Line label="Удержано" value={fmtMoney(data.depositWithheld)} />
            <Line label="На руках (активные)" value={fmtMoney(data.activeDepositTotal)} bold />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Склад (оценка)</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            <Line label="Себестоимость остатков" value={fmtMoney(data.stockValueCost)} />
            <Line label="Розничная стоимость" value={fmtMoney(data.stockValueRetail)} />
            <Line label="Поступления в периоде" value={fmtMoney(data.intakeCost)} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
