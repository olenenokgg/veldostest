import { supabase } from "@/integrations/supabase/client";

export type PayBuckets = { qr: number; card: number; cash: number; other: number };
export type ShiftData = {
  issues: { count: number; amount: number };
  returns: { count: number; amount: number };
  extensions: { count: number; amount: number };
  repairs: { count: number; amount: number };
  partSales: { count: number; amount: number };
  bikeSales: { count: number; amount: number };
  expenses: { count: number; amount: number };
  pay: PayBuckets;
  revenue: number;
};

const sb = supabase as any;

const emptyPay = (): PayBuckets => ({ qr: 0, card: 0, cash: 0, other: 0 });
const addPay = (p: PayBuckets, src: string | null | undefined, amount: number) => {
  const a = Number(amount) || 0;
  if (!a) return;
  if (src === "qr") p.qr += a;
  else if (src === "card") p.card += a;
  else if (src === "cash" || !src) p.cash += a;
  else p.other += a;
};

const repairTotal = (r: any) => {
  if (r.total_override != null) return Number(r.total_override);
  const sub = Number(r.parts_cost || 0) + Number(r.labor_cost || 0);
  return Math.max(0, sub * (1 - Number(r.discount || 0) / 100));
};

export async function computeShift(locationId: string, fromIso: string, toIso: string): Promise<ShiftData> {
  const [{ data: bikes }, { data: products }] = await Promise.all([
    sb.from("bikes").select("id").eq("location_id", locationId),
    sb.from("products").select("id").eq("location_id", locationId),
  ]);
  const bikeIds: string[] = (bikes ?? []).map((b: any) => b.id);
  const productIds: string[] = (products ?? []).map((p: any) => p.id);
  const none = ["00000000-0000-0000-0000-000000000000"];

  const [issued, returned, ext, repairs, sales, bikeSales, expenses] = await Promise.all([
    sb.from("rentals").select("id,amount_paid,payment_source").in("bike_id", bikeIds.length ? bikeIds : none)
      .gte("created_at", fromIso).lte("created_at", toIso),
    sb.from("rentals").select("id,damage_charge,other_charge,damage_payment_source").in("bike_id", bikeIds.length ? bikeIds : none)
      .not("returned_at", "is", null).gte("returned_at", fromIso).lte("returned_at", toIso),
    sb.from("rental_extensions").select("rental_id,amount,payment_source").eq("location_id", locationId)
      .gte("created_at", fromIso).lte("created_at", toIso),
    sb.from("repairs").select("parts_cost,labor_cost,discount,total_override,payment_source").eq("location_id", locationId)
      .in("status", ["completed", "paid_out"]).gte("completed_at", fromIso).lte("completed_at", toIso),
    sb.from("product_sales").select("total,quantity,payment_source").in("product_id", productIds.length ? productIds : none)
      .gte("created_at", fromIso).lte("created_at", toIso),
    sb.from("sale_contracts").select("amount").eq("location_id", locationId)
      .gte("created_at", fromIso).lte("created_at", toIso),
    sb.from("expenses").select("amount").eq("location_id", locationId)
      .gte("spent_at", fromIso).lte("spent_at", toIso),
  ]);

  const pay = emptyPay();
  const issuedRows = issued.data ?? [];
  // Доплаты за продления хранятся внутри суммы аренды — вычитаем их из суммы выдачи
  let extByRental: Record<string, number> = {};
  if (issuedRows.length) {
    const { data: allExt } = await sb.from("rental_extensions").select("rental_id,amount").in("rental_id", issuedRows.map((r: any) => r.id));
    for (const e of allExt ?? []) extByRental[e.rental_id] = (extByRental[e.rental_id] ?? 0) + Number(e.amount || 0);
  }
  let issuesAmount = 0;
  for (const r of issuedRows) {
    const a = Math.max(0, Number(r.amount_paid || 0) - (extByRental[r.id] ?? 0));
    issuesAmount += a; addPay(pay, r.payment_source, a);
  }
  let returnsAmount = 0;
  for (const r of returned.data ?? []) {
    const a = Number(r.damage_charge || 0) + Number(r.other_charge || 0);
    returnsAmount += a; addPay(pay, r.damage_payment_source, a);
  }
  let extAmount = 0;
  for (const e of ext.data ?? []) { extAmount += Number(e.amount || 0); addPay(pay, e.payment_source, Number(e.amount || 0)); }
  let repairsAmount = 0;
  for (const r of repairs.data ?? []) { const a = repairTotal(r); repairsAmount += a; addPay(pay, r.payment_source, a); }
  let salesAmount = 0, salesQty = 0;
  for (const s of sales.data ?? []) { salesAmount += Number(s.total || 0); salesQty += Number(s.quantity || 0); addPay(pay, s.payment_source, Number(s.total || 0)); }
  let bikeAmount = 0;
  for (const s of bikeSales.data ?? []) { bikeAmount += Number(s.amount || 0); addPay(pay, "cash", Number(s.amount || 0)); }
  const expAmount = (expenses.data ?? []).reduce((s: number, e: any) => s + Number(e.amount || 0), 0);

  return {
    issues: { count: issuedRows.length, amount: issuesAmount },
    returns: { count: (returned.data ?? []).length, amount: returnsAmount },
    extensions: { count: (ext.data ?? []).length, amount: extAmount },
    repairs: { count: (repairs.data ?? []).length, amount: repairsAmount },
    partSales: { count: salesQty, amount: salesAmount },
    bikeSales: { count: (bikeSales.data ?? []).length, amount: bikeAmount },
    expenses: { count: (expenses.data ?? []).length, amount: expAmount },
    pay,
    revenue: issuesAmount + returnsAmount + extAmount + repairsAmount + salesAmount + bikeAmount,
  };
}

/** Остаток наличных: последняя установка + наличные приходы − расходы − изъятия + внесения */
export async function computeCashBalance(locationId: string): Promise<{ balance: number; since: string | null }> {
  const { data: setRow } = await sb.from("cash_movements").select("amount,created_at").eq("location_id", locationId)
    .eq("kind", "set").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!setRow) return { balance: 0, since: null };
  const since = setRow.created_at as string;
  const now = new Date().toISOString();
  const [shift, { data: moves }] = await Promise.all([
    computeShift(locationId, since, now),
    sb.from("cash_movements").select("kind,amount").eq("location_id", locationId).neq("kind", "set").gt("created_at", since),
  ]);
  let bal = Number(setRow.amount || 0) + shift.pay.cash - shift.expenses.amount;
  for (const m of moves ?? []) bal += m.kind === "deposit" ? Number(m.amount) : -Number(m.amount);
  return { balance: bal, since };
}

export const moscowDayStart = (d = new Date()) => {
  const msk = new Date(d.getTime() + 3 * 3600_000);
  const iso = msk.toISOString().slice(0, 10);
  return { date: iso, fromIso: new Date(`${iso}T00:00:00+03:00`).toISOString() };
};

const emptyShift = (): ShiftData => ({
  issues: { count: 0, amount: 0 },
  returns: { count: 0, amount: 0 },
  extensions: { count: 0, amount: 0 },
  repairs: { count: 0, amount: 0 },
  partSales: { count: 0, amount: 0 },
  bikeSales: { count: 0, amount: 0 },
  expenses: { count: 0, amount: 0 },
  pay: emptyPay(),
  revenue: 0,
});

const addCount = (a: { count: number; amount: number }, b: { count: number; amount: number }) =>
  ({ count: a.count + b.count, amount: a.amount + b.amount });

/** Сводка за день по нескольким пунктам сразу (город или все пункты). */
export async function computeShiftMulti(locationIds: string[], fromIso: string, toIso: string): Promise<ShiftData> {
  const parts = await Promise.all(locationIds.map((id) => computeShift(id, fromIso, toIso)));
  const acc = emptyShift();
  for (const p of parts) {
    acc.issues = addCount(acc.issues, p.issues);
    acc.returns = addCount(acc.returns, p.returns);
    acc.extensions = addCount(acc.extensions, p.extensions);
    acc.repairs = addCount(acc.repairs, p.repairs);
    acc.partSales = addCount(acc.partSales, p.partSales);
    acc.bikeSales = addCount(acc.bikeSales, p.bikeSales);
    acc.expenses = addCount(acc.expenses, p.expenses);
    acc.pay.qr += p.pay.qr;
    acc.pay.card += p.pay.card;
    acc.pay.cash += p.pay.cash;
    acc.pay.other += p.pay.other;
    acc.revenue += p.revenue;
  }
  return acc;
}

/** Наличные в кассе по всем пунктам суммы. */
export async function computeCashBalanceMulti(locationIds: string[]): Promise<number> {
  const parts = await Promise.all(locationIds.map((id) => computeCashBalance(id)));
  return parts.reduce((s, p) => s + p.balance, 0);
}
