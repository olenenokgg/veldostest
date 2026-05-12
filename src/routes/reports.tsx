import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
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
import { Download, FileText } from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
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
  const [preset, setPreset] = useState<Preset>("month");
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");

  const range = useMemo(() => {
    if (preset === "custom") {
      const f = from ? new Date(from) : new Date(2000, 0, 1);
      const t = to ? new Date(to + "T23:59:59") : new Date();
      return { from: f, to: t };
    }
    return presetRange(preset);
  }, [preset, from, to]);

  const { data, isLoading } = useQuery({
    queryKey: ["report", preset, from, to],
    queryFn: async () => {
      const fromIso = range.from.toISOString();
      const toIso = range.to.toISOString();
      const [sales, rentals, repairs, products] = await Promise.all([
        supabase.from("product_sales")
          .select("id,quantity,unit_price,total,created_at,product:products(name,cost)")
          .gte("created_at", fromIso).lte("created_at", toIso)
          .order("created_at", { ascending: false }),
        supabase.from("rentals")
          .select("id,amount_paid,created_at,status")
          .gte("created_at", fromIso).lte("created_at", toIso),
        supabase.from("repairs")
          .select("id,parts_cost,labor_cost,created_at")
          .gte("created_at", fromIso).lte("created_at", toIso),
        supabase.from("products").select("id,name,sku,stock,price,cost").order("name"),
      ]);

      const salesRows = sales.data ?? [];
      const itemsSold = salesRows.reduce((s, r: any) => s + Number(r.quantity || 0), 0);
      const salesTotal = salesRows.reduce((s, r: any) => s + Number(r.total || 0), 0);
      const salesCost = salesRows.reduce((s, r: any) => s + Number(r.product?.cost || 0) * Number(r.quantity || 0), 0);
      const rentalsTotal = (rentals.data ?? []).reduce((s, r: any) => s + Number(r.amount_paid || 0), 0);
      const repairsRevenue = (repairs.data ?? []).reduce((s, r: any) => s + Number(r.labor_cost || 0), 0);
      const repairsParts = (repairs.data ?? []).reduce((s, r: any) => s + Number(r.parts_cost || 0), 0);

      // aggregate per product
      const perProduct: Record<string, { name: string; qty: number; revenue: number; cost: number }> = {};
      for (const s of salesRows as any[]) {
        const id = s.product?.name ?? "—";
        const key = id;
        if (!perProduct[key]) perProduct[key] = { name: id, qty: 0, revenue: 0, cost: 0 };
        perProduct[key].qty += Number(s.quantity || 0);
        perProduct[key].revenue += Number(s.total || 0);
        perProduct[key].cost += Number(s.product?.cost || 0) * Number(s.quantity || 0);
      }

      return {
        itemsSold, salesTotal, salesCost, rentalsTotal, repairsRevenue, repairsParts,
        perProduct: Object.values(perProduct),
        products: products.data ?? [],
        salesCount: salesRows.length,
        rentalsCount: (rentals.data ?? []).length,
        repairsCount: (repairs.data ?? []).length,
      };
    },
    enabled: isOwner,
  });

  if (!isOwner) {
    return <p className="text-muted-foreground">Доступ только для владельца.</p>;
  }

  const fmtRange = () =>
    `${range.from.toLocaleDateString("ru-RU")} — ${range.to.toLocaleDateString("ru-RU")}`;

  const exportPDF = () => {
    if (!data) return;
    try {
      const doc = new jsPDF();
      // jsPDF default font does not support cyrillic. Use a workaround: transliterate.
      // Better: include Roboto font. To stay lightweight, we'll use built-in and translit.
      const tr = (s: string) => translit(s);
      doc.setFontSize(16);
      doc.text(tr("Отчёт ВелоПрокат"), 14, 18);
      doc.setFontSize(10);
      doc.text(tr(`Период: ${presetLabel[preset]} (${fmtRange()})`), 14, 26);
      doc.text(tr(`Сформирован: ${new Date().toLocaleString("ru-RU")}`), 14, 32);

      autoTable(doc, {
        startY: 40,
        head: [[tr("Показатель"), tr("Значение")]],
        body: [
          [tr("Продано единиц товара"), String(data.itemsSold)],
          [tr("Кол-во продаж"), String(data.salesCount)],
          [tr("Выручка с продаж"), fmtMoney(data.salesTotal)],
          [tr("Себестоимость проданного"), fmtMoney(data.salesCost)],
          [tr("Прибыль с продаж"), fmtMoney(data.salesTotal - data.salesCost)],
          [tr("Кол-во аренд"), String(data.rentalsCount)],
          [tr("Выручка с аренды"), fmtMoney(data.rentalsTotal)],
          [tr("Кол-во ремонтов"), String(data.repairsCount)],
          [tr("Выручка ремонтов (работа)"), fmtMoney(data.repairsRevenue)],
          [tr("Запчасти (расход)"), fmtMoney(data.repairsParts)],
          [tr("Итого выручка"), fmtMoney(data.salesTotal + data.rentalsTotal + data.repairsRevenue)],
          [tr("Итого прибыль"), fmtMoney(data.salesTotal - data.salesCost + data.rentalsTotal + data.repairsRevenue - data.repairsParts)],
        ],
        styles: { fontSize: 10 },
        headStyles: { fillColor: [33, 33, 33] },
      });

      if (data.perProduct.length) {
        autoTable(doc, {
          startY: (doc as any).lastAutoTable.finalY + 8,
          head: [[tr("Товар"), tr("Кол-во"), tr("Выручка"), tr("Себестоимость"), tr("Прибыль")]],
          body: data.perProduct.map((p) => [
            tr(p.name), String(p.qty), fmtMoney(p.revenue), fmtMoney(p.cost), fmtMoney(p.revenue - p.cost),
          ]),
          styles: { fontSize: 9 },
        });
      }

      autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY + 8,
        head: [[tr("Остатки на складе"), tr("Артикул"), tr("Остаток"), tr("Цена")]],
        body: (data.products as any[]).map((p) => [
          tr(p.name), tr(p.sku ?? "—"), String(p.stock), fmtMoney(p.price),
        ]),
        styles: { fontSize: 9 },
      });

      doc.save(`report_${preset}_${new Date().toISOString().slice(0, 10)}.pdf`);
      toast.success("Отчёт сохранён");
    } catch (e: any) {
      toast.error(e.message);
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
          <p className="text-xs text-muted-foreground">Диапазон: {fmtRange()}</p>
        </CardContent>
      </Card>

      {data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label="Продано единиц" value={String(data.itemsSold)} />
          <Stat label="Выручка с продаж" value={fmtMoney(data.salesTotal)} />
          <Stat label="Прибыль с продаж" value={fmtMoney(data.salesTotal - data.salesCost)} />
          <Stat label="Аренд" value={String(data.rentalsCount)} />
          <Stat label="Выручка с аренды" value={fmtMoney(data.rentalsTotal)} />
          <Stat label="Ремонтов" value={String(data.repairsCount)} />
          <Stat label="Выручка ремонтов" value={fmtMoney(data.repairsRevenue)} />
          <Stat label="Запчасти (расход)" value={fmtMoney(data.repairsParts)} />
          <Stat label="Итого прибыль" value={fmtMoney(data.salesTotal - data.salesCost + data.rentalsTotal + data.repairsRevenue - data.repairsParts)} highlight />
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className={`mt-2 text-2xl font-bold ${highlight ? "text-primary" : ""}`}>{value}</div>
      </CardContent>
    </Card>
  );
}

// Cyrillic transliteration for jsPDF default fonts (which lack Cyrillic glyphs).
const TR_MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};
function translit(s: string): string {
  return (s ?? "").split("").map((ch) => {
    const lower = ch.toLowerCase();
    const m = TR_MAP[lower];
    if (m === undefined) return ch;
    return ch === lower ? m : m.charAt(0).toUpperCase() + m.slice(1);
  }).join("");
}
