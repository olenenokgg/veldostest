import { repairIncomeFilter, repairIncomeDate } from "./repair-income";
import { cleanSplits, commissionFor, paymentLabelOf, paymentParts } from "@/lib/finance";
import { supabase } from "@/integrations/supabase/client";
import { fmtMoney } from "@/lib/format";
import { fetchAllRows } from "@/lib/report-data";

export type PayBuckets = { qr: number; card: number; cash: number; other: number };
export type ShiftData = {
  issues: { count: number; amount: number };
  returns: { count: number; amount: number };
  extensions: { count: number; amount: number };
  repairs: { count: number; amount: number };
  partSales: { count: number; amount: number };
  bikeSales: { count: number; amount: number };
  expenses: { count: number; amount: number };
  deposits?: { received: { count: number; amount: number }; returned: { count: number; amount: number }; withheld?: { count: number; amount: number } };
  pay: PayBuckets;
  revenue: number;
};

const sb = supabase as any;

const emptyPay = (): PayBuckets => ({ qr: 0, card: 0, cash: 0, other: 0 });
const addPay = (p: PayBuckets, src: string | null | undefined, amount: number, splits?: unknown) => {
  if (cleanSplits(splits).length) {
    for (const part of paymentParts(src, splits, amount)) addPay(p, part.source, part.amount);
    return;
  }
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

/**
 * Новые деньги при возврате: удержание из залога уже лежит в кассе как залог,
 * поэтому в приход по способам оплаты идёт только доплата сверх удержанного.
 */
export const returnMoney = (r: { damage_charge?: any; other_charge?: any; deposit?: any; deposit_returned?: any }) => {
  const charge = Number(r.damage_charge || 0) + Number(r.other_charge || 0);
  const kept = Math.max(0, Number(r.deposit || 0) - Number(r.deposit_returned || 0));
  const fromDeposit = Math.min(charge, kept);
  return { charge, fromDeposit, paid: charge - fromDeposit };
};

/**
 * С какого момента удержание из залога перестаёт прибавляться к кассе. Возвраты до этой даты
 * считаются по-старому, чтобы уже сверенный остаток кассы не менялся задним числом.
 */
export const DEPOSIT_WITHHOLDING_SINCE = "2026-12-20T21:00:00.000Z";

/** Деньги возврата для кассы и способов оплаты: новое правило только для возвратов с даты его введения. */
export const returnCashMoney = (r: { returned_at?: string | null; damage_charge?: any; other_charge?: any; deposit?: any; deposit_returned?: any }) => {
  const m = returnMoney(r);
  const legacy = !!r.returned_at && Date.parse(r.returned_at) < Date.parse(DEPOSIT_WITHHOLDING_SINCE);
  return legacy ? { charge: m.charge, fromDeposit: 0, paid: m.charge } : m;
};

/** Комиссия с доплат при возврате: только с новых денег, удержанное из залога уже было принято как залог. */
export const returnChargeCommission = (rows: readonly any[]) =>
  rows.reduce((s, r) => s + commissionFor(r.damage_payment_source, r.damage_payment_splits, returnMoney(r).paid), 0);

export async function computeShift(locationId: string, fromIso: string, toIso: string, client: any = supabase): Promise<ShiftData> {
  const sb = client;
  const [{ data: bikes }, { data: products }] = await Promise.all([
    sb.from("bikes").select("id").eq("location_id", locationId),
    sb.from("products").select("id").eq("location_id", locationId),
  ]);
  const bikeIds: string[] = (bikes ?? []).map((b: any) => b.id);
  const productIds: string[] = (products ?? []).map((p: any) => p.id);
  const none = ["00000000-0000-0000-0000-000000000000"];

  // Все строки периода страницами: касса считается с даты последней сверки и не должна обрезаться на лимите выдачи
  const [issued, returned, ext, repairs, sales, bikeSales, expenses] = (await Promise.all([
    sb.from("rentals").select("id,amount_paid,payment_source,payment_splits,deposit").in("bike_id", bikeIds.length ? bikeIds : none)
      .neq("status", "pending").gte("start_date", fromIso).lte("start_date", toIso),
    sb.from("rentals").select("id,returned_at,damage_charge,other_charge,damage_payment_source,damage_payment_splits,deposit,deposit_returned").in("bike_id", bikeIds.length ? bikeIds : none)
      .not("returned_at", "is", null).gte("returned_at", fromIso).lte("returned_at", toIso),
    sb.from("rental_extensions").select("rental_id,amount,payment_source,payment_splits").eq("location_id", locationId)
      .gte("created_at", fromIso).lte("created_at", toIso),
    sb.from("repairs").select("parts_cost,labor_cost,discount,total_override,payment_source,payment_splits").eq("location_id", locationId)
      .in("status", ["completed", "paid_out"]).or(repairIncomeFilter(fromIso, toIso)),
    sb.from("product_sales").select("total,quantity,payment_source,payment_splits").in("product_id", productIds.length ? productIds : none)
      .gte("created_at", fromIso).lte("created_at", toIso),
    sb.from("sale_contracts").select("amount").eq("location_id", locationId)
      .gte("created_at", fromIso).lte("created_at", toIso),
    sb.from("expenses").select("amount").eq("location_id", locationId)
      .gte("spent_at", fromIso).lte("spent_at", toIso),
  ].map((q) => fetchAllRows(q)))).map((data) => ({ data }));
  const pay = emptyPay();
  const deposits = { received: { count: 0, amount: 0 }, returned: { count: 0, amount: 0 }, withheld: { count: 0, amount: 0 } };
  const issuedRows = issued.data ?? [];
  // Доплаты за продления хранятся внутри суммы аренды — вычитаем их из суммы выдачи
  let extByRental: Record<string, number> = {};
  if (issuedRows.length) {
    const ids = issuedRows.map((r: any) => r.id);
    const allExt: any[] = [];
    for (let i = 0; i < ids.length; i += 200) allExt.push(...await fetchAllRows(sb.from("rental_extensions").select("rental_id,amount").in("rental_id", ids.slice(i, i + 200))));
    for (const e of allExt) extByRental[e.rental_id] = (extByRental[e.rental_id] ?? 0) + Number(e.amount || 0);
  }
  let issuesAmount = 0;
  for (const r of issuedRows) {
    const a = Math.max(0, Number(r.amount_paid || 0) - (extByRental[r.id] ?? 0));
    issuesAmount += a; addPay(pay, r.payment_source, a, r.payment_splits);
    const deposit = Number(r.deposit) || 0;
    if (deposit > 0) { deposits.received.count++; deposits.received.amount += deposit; }
  }
  let returnsAmount = 0;
  for (const r of returned.data ?? []) {
    const { charge: a, fromDeposit, paid } = returnCashMoney(r);
    returnsAmount += a; addPay(pay, r.damage_payment_source, paid, r.damage_payment_splits);
    if (fromDeposit > 0) { deposits.withheld.count++; deposits.withheld.amount += fromDeposit; }
    const deposit = Number(r.deposit_returned) || 0;
    if (deposit > 0) { deposits.returned.count++; deposits.returned.amount += deposit; }
  }
  let extAmount = 0;
  for (const e of ext.data ?? []) { extAmount += Number(e.amount || 0); addPay(pay, e.payment_source, Number(e.amount || 0), e.payment_splits); }
  let repairsAmount = 0;
  for (const r of repairs.data ?? []) { const a = repairTotal(r); repairsAmount += a; addPay(pay, r.payment_source, a, r.payment_splits); }
  let salesAmount = 0, salesQty = 0;
  for (const s of sales.data ?? []) { salesAmount += Number(s.total || 0); salesQty += Number(s.quantity || 0); addPay(pay, s.payment_source, Number(s.total || 0), s.payment_splits); }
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
    deposits,
    pay,
    revenue: issuesAmount + returnsAmount + extAmount + repairsAmount + salesAmount + bikeAmount,
  };
}

/** Остаток наличных: последняя установка + наличные приходы − расходы − изъятия + внесения */
export async function computeCashBalance(locationId: string, client: any = supabase): Promise<{ balance: number; since: string | null }> {
  const sb = client;
  const { data: setRow, error: setError } = await sb.from("cash_movements").select("amount,created_at").eq("location_id", locationId)
    .eq("kind", "set").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (setError) throw setError;
  if (!setRow) return { balance: 0, since: null };
  const since = setRow.created_at as string;
  const now = new Date().toISOString();
  const [shift, { data: moves, error: movesError }] = await Promise.all([
    computeShift(locationId, since, now, client),
    sb.from("cash_movements").select("kind,amount").eq("location_id", locationId).neq("kind", "set").gt("created_at", since),
  ]);
  if (movesError) throw movesError;
  let bal = Number(setRow.amount || 0) + shift.pay.cash - shift.expenses.amount
    + (shift.deposits?.received.amount ?? 0) - (shift.deposits?.returned.amount ?? 0);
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
  deposits: { received: { count: 0, amount: 0 }, returned: { count: 0, amount: 0 }, withheld: { count: 0, amount: 0 } },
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
    if (acc.deposits && p.deposits) {
      acc.deposits.received = addCount(acc.deposits.received, p.deposits.received);
      acc.deposits.returned = addCount(acc.deposits.returned, p.deposits.returned);
      if (acc.deposits.withheld && p.deposits.withheld) acc.deposits.withheld = addCount(acc.deposits.withheld, p.deposits.withheld);
    }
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

export type ShiftDetailRow = {
  time: string | null;
  title: string;
  sub?: string;
  amount: number;
  pay?: string | null;
  splits?: unknown;
};

export type ShiftDetails = {
  active: ShiftDetailRow[];
  issues: ShiftDetailRow[];
  returns: ShiftDetailRow[];
  extensions: ShiftDetailRow[];
  repairs: ShiftDetailRow[];
  partSales: ShiftDetailRow[];
  bikeSales: ShiftDetailRow[];
  expenses: ShiftDetailRow[];
};

export const payLabel = (s?: string | null, splits?: unknown) =>
  (s === "mixed" || cleanSplits(splits).length > 1) ? paymentLabelOf(s, splits) : ({ bank_transfer: "Безналичная оплата", yandex_pro: "Яндекс Про", qr: "Qr", card: "Карта", cash: "Наличные" }[s ?? "cash"] ?? (s || "Наличные"));

const fmtT = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : null;

const bikeTitle = (b: any) =>
  `Вел. №${b?.serial_number ?? "—"}${b?.model ? ` · ${b.model}` : ""}`;

/**
 * Достаёт из заметок аренды текст конкретного продления (строка
 * «[Продление dd.mm.yyyy, чч:мм, …]») по времени создания и числу дней.
 */
export const extensionNote = (notes: string | null | undefined, createdAt: string | null | undefined, days?: number | null): string | null => {
  if (!notes) return null;
  const lines = String(notes).split("\n").filter((l) => l.includes("[Продление"));
  if (!lines.length) return null;
  const strip = (l: string) => {
    let s = l.replace(/^\s*\[Продление\s*/, "");
    const m = s.match(/^(\d{2}\.\d{2}\.\d{4},\s*\d{1,2}:\d{2})\s*[\],]?\s*/);
    if (m) s = s.slice(m[0].length);
    return s.replace(/\]\s*$/, "").trim() || null;
  };
  if (createdAt) {
    const stamp = new Date(createdAt).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" });
    const byStamp = lines.find((l) => l.includes(stamp));
    if (byStamp) return strip(byStamp);
  }
  if (days != null) {
    const byDays = lines.find((l) => l.includes(`+${days} дн.`));
    if (byDays) return strip(byDays);
  }
  return strip(lines[lines.length - 1]);
};

/** Подробности всех операций дня по пунктам (для кнопки «Подробнее» на дашборде). */
export async function fetchShiftDetails(locationIds: string[], fromIso: string, toIso: string): Promise<ShiftDetails> {
  const none = ["00000000-0000-0000-0000-000000000000"];
  const ids = locationIds.length ? locationIds : none;
  const inIds = locationIds.length ? locationIds : none;

  const [issuesQ, returnsQ, extQ, repairsQ, salesQ, bikeSalesQ, expensesQ, activeQ] = await Promise.all([
    sb.from("rentals").select("id,amount_paid,payment_source,payment_splits,contract_number,start_date,bike:bikes!inner(location_id,serial_number,model),customer:customers(full_name)")
      .neq("status", "pending").in("bike.location_id", inIds).gte("start_date", fromIso).lte("start_date", toIso).order("start_date"),
    sb.from("rentals").select("id,damage_charge,other_charge,damage_payment_source,damage_payment_splits,contract_number,returned_at,bike:bikes!inner(location_id,serial_number,model),customer:customers(full_name)")
      .in("bike.location_id", inIds).not("returned_at", "is", null).gte("returned_at", fromIso).lte("returned_at", toIso).order("returned_at"),
    sb.from("rental_extensions").select("rental_id,amount,payment_source,payment_splits,created_at,days,rental:rentals(contract_number,notes,bike:bikes(serial_number,model))")
      .in("location_id", inIds).gte("created_at", fromIso).lte("created_at", toIso).order("created_at"),
    sb.from("repairs").select("repair_number,bike_label,bike_id,description,parts_cost,labor_cost,discount,total_override,payment_source,payment_splits,completed_at,debt_paid_at,customer:customers(full_name)")
      .in("location_id", inIds).in("status", ["completed", "paid_out"]).or(repairIncomeFilter(fromIso, toIso)).order("completed_at"),
    sb.from("product_sales").select("quantity,total,unit_price,payment_source,payment_splits,created_at,product:products!inner(location_id,name)")
      .in("product.location_id", inIds).gte("created_at", fromIso).lte("created_at", toIso).order("created_at"),
    sb.from("sale_contracts").select("number,buyer_name,amount,created_at")
      .in("location_id", inIds).gte("created_at", fromIso).lte("created_at", toIso).order("created_at"),
    sb.from("expenses").select("amount,note,category,spent_at,created_by")
      .in("location_id", inIds).gte("spent_at", fromIso).lte("spent_at", toIso).order("spent_at"),
    sb.from("rentals").select("id,amount_paid,contract_number,end_date,bike:bikes!inner(location_id,serial_number,model),customer:customers(full_name)")
      .eq("status", "active").in("bike.location_id", inIds).order("end_date"),
  ]);

  // Доплаты за продления внутри суммы выдачи — как в сводке
  let extByRental: Record<string, number> = {};
  const issuedRows = issuesQ.data ?? [];
  if (issuedRows.length) {
    const { data: allExt } = await sb.from("rental_extensions").select("rental_id,amount").in("rental_id", issuedRows.map((r: any) => r.id));
    for (const e of allExt ?? []) extByRental[e.rental_id] = (extByRental[e.rental_id] ?? 0) + Number(e.amount || 0);
  }

  // Авторы расходов
  const creatorIds = [...new Set((expensesQ.data ?? []).map((e: any) => e.created_by).filter(Boolean))] as string[];
  const profMap: Record<string, string> = {};
  if (creatorIds.length) {
    const { data: profs } = await sb.from("profiles").select("id,full_name").in("id", creatorIds);
    for (const p of profs ?? []) profMap[p.id] = p.full_name ?? "";
  }

  const issues = issuedRows.map((r: any) => ({
    time: fmtT(r.start_date),
    title: bikeTitle(r.bike),
    sub: `Договор №${r.contract_number ?? "—"}${r.customer?.full_name ? ` · ${r.customer.full_name}` : ""}`,
    amount: Math.max(0, Number(r.amount_paid || 0) - (extByRental[r.id] ?? 0)),
    pay: r.payment_source, splits: r.payment_splits,
  }));

  const returns = (returnsQ.data ?? []).map((r: any) => ({
    time: fmtT(r.returned_at),
    title: bikeTitle(r.bike),
    sub: `Договор №${r.contract_number ?? "—"}${r.customer?.full_name ? ` · ${r.customer.full_name}` : ""}`,
    amount: Number(r.damage_charge || 0) + Number(r.other_charge || 0),
    pay: r.damage_payment_source, splits: r.damage_payment_splits,
  }));

  const extensions = (extQ.data ?? []).map((e: any) => {
    const note = extensionNote(e.rental?.notes, e.created_at, e.days);
    return {
      time: fmtT(e.created_at),
      title: `Договор №${e.rental?.contract_number ?? "—"}${e.rental?.bike ? ` · ${bikeTitle(e.rental.bike)}` : ""}`,
      sub: [`+${e.days ?? "?"} дн.`, note ?? undefined].filter(Boolean).join(" · "),
      amount: Number(e.amount || 0),
      pay: e.payment_source, splits: e.payment_splits,
    };
  });

  const repairs = (repairsQ.data ?? []).map((r: any) => ({
    time: fmtT(repairIncomeDate(r)),
    title: `Ремонт №${r.repair_number ?? "—"}${r.bike_label ? ` · ${r.bike_label}` : ""}`,
    sub: [r.customer?.full_name, r.description].filter(Boolean).join(" · "),
    amount: repairTotal(r),
    pay: r.payment_source, splits: r.payment_splits,
  }));

  const partSales = (salesQ.data ?? []).map((s: any) => ({
    time: fmtT(s.created_at),
    title: s.product?.name ?? "Товар",
    sub: `${s.quantity} шт. × ${fmtMoney(s.unit_price)}`,
    amount: Number(s.total || 0),
    pay: s.payment_source, splits: s.payment_splits,
  }));

  const bikeSales = (bikeSalesQ.data ?? []).map((s: any) => ({
    time: fmtT(s.created_at),
    title: `Договор №${s.number ?? "—"}`,
    sub: s.buyer_name || undefined,
    amount: Number(s.amount || 0),
    pay: "cash",
  }));

  const expenses = (expensesQ.data ?? []).map((e: any) => ({
    time: fmtT(e.spent_at),
    title: e.note || e.category || "Расход",
    sub: e.created_by ? profMap[e.created_by] : undefined,
    amount: Number(e.amount || 0),
    pay: null,
  }));

  const active = (activeQ.data ?? []).map((r: any) => ({
    time: null,
    title: bikeTitle(r.bike),
    sub: `Договор №${r.contract_number ?? "—"}${r.customer?.full_name ? ` · ${r.customer.full_name}` : ""} · до ${fmtT(r.end_date)}`,
    amount: 0,
    pay: null,
  }));

  return { active, issues, returns, extensions, repairs, partSales, bikeSales, expenses };
}
