/// <reference types="bun" />
import { describe, expect, test, mock } from "bun:test";

mock.module("@/integrations/supabase/client", () => ({ supabase: {} }));
const { computeShift, computeCashBalance, extensionNote, returnChargeCommission, returnCashMoney } = await import("./shift-report");

const from = "2026-10-26T21:00:00.000Z";
const to = "2026-10-27T12:00:00.000Z";

function clientFor(rows: Record<string, any[]>, failingTable?: string) {
  return {
    from(table: string) {
      let result = [...(rows[table] ?? [])];
      const query: any = {
        select: () => query,
        // These fixtures have no repair rows; the production repair filter is covered separately.
        or: () => query,
        eq: (key: string, value: any) => { result = result.filter(r => r[key] === value); return query; },
        neq: (key: string, value: any) => { result = result.filter(r => r[key] !== value); return query; },
        in: (key: string, values: any[]) => { result = result.filter(r => values.includes(r[key])); return query; },
        gte: (key: string, value: string) => { result = result.filter(r => r[key] >= value); return query; },
        gt: (key: string, value: string) => { result = result.filter(r => r[key] > value); return query; },
        lte: (key: string, value: string) => { result = result.filter(r => r[key] <= value); return query; },
        not: (key: string) => { result = result.filter(r => r[key] != null); return query; },
        order: (key: string, options: { ascending: boolean }) => { result.sort((a, b) => String(a[key]).localeCompare(String(b[key])) * (options.ascending ? 1 : -1)); return query; },
        range: (a: number, b: number) => { const page: any = { ...query, then: (resolve: any, reject: any) => Promise.resolve({ data: result.slice(a, b + 1), error: table === failingTable ? new Error("Read failed") : null }).then(resolve, reject) }; return page; },
        limit: (n: number) => { result = result.slice(0, n); return query; },
        maybeSingle: async () => ({ data: result[0] ?? null, error: null }),
        then: (resolve: any, reject: any) => Promise.resolve({ data: result, error: table === failingTable ? new Error("Read failed") : null }).then(resolve, reject),
      };
      return query;
    },
  };
}

const fixture = () => ({
  bikes: [{ id: "bike", location_id: "lublino" }],
  products: [],
  rentals: [{ id: "38", bike_id: "bike", status: "active", created_at: "2026-10-26T10:00:00.000Z", start_date: "2026-10-27T07:24:00.000Z", amount_paid: 4500, payment_source: "card", deposit: 2000 }],
  cash_movements: [{ location_id: "lublino", kind: "set", amount: 10000, created_at: from }],
});

describe("shift accounting", () => {
  test("bank transfer counts as revenue but not cash in shift and drawer", async () => {
    const rows = fixture();
    rows.rentals[0]!.payment_source = "bank_transfer";
    rows.rentals[0]!.deposit = 0;
    const shift = await computeShift("lublino", from, to, clientFor(rows));
    expect(shift.revenue).toBe(4500);
    expect(shift.pay.other).toBe(4500);
    expect(shift.pay.cash).toBe(0);
    expect((await computeCashBalance("lublino", clientFor(rows))).balance).toBe(10000);
  });
  test("today's issued contract is 4500 by card even when its draft was created yesterday", async () => {
    const shift = await computeShift("lublino", from, to, clientFor(fixture()));
    expect(shift.issues).toEqual({ count: 1, amount: 4500 });
    expect(shift.pay.card).toBe(4500);
  });
  test("2000 cash deposit is separate from the 4500 revenue", async () => {
    const shift = await computeShift("lublino", from, to, clientFor(fixture()));
    expect(shift.deposits?.received).toEqual({ count: 1, amount: 2000 });
    expect(shift.revenue).toBe(4500);
    expect(shift.pay.cash).toBe(0);
  });
  test("2000 cash deposit increases drawer balance", async () => {
    expect((await computeCashBalance("lublino", clientFor(fixture()))).balance).toBe(12000);
  });
  test("returning the 2000 deposit decreases cash but not revenue", async () => {
    const rows = fixture();
    rows.rentals = [{ ...rows.rentals[0], status: "returned", start_date: "2026-10-25T07:24:00.000Z", returned_at: "2026-10-27T07:24:00.000Z", deposit_returned: 2000 } as any];
    const shift = await computeShift("lublino", from, to, clientFor(rows));
    expect(shift.deposits?.returned.amount).toBe(2000);
    expect(shift.revenue).toBe(0);
    expect((await computeCashBalance("lublino", clientFor(rows))).balance).toBe(8000);
  });
  test("unissued draft does not create revenue or cash deposit", async () => {
    const rows = fixture();
    rows.rentals[0].status = "pending";
    const shift = await computeShift("lublino", from, to, clientFor(rows));
    expect(shift.issues.count).toBe(0);
    expect(shift.deposits?.received.amount).toBe(0);
    expect(shift.revenue).toBe(0);
  });
  test("failed rental reads do not silently display zero revenue", async () => {
    await expect(computeShift("lublino", from, to, clientFor(fixture(), "rentals"))).rejects.toThrow("Read failed");
  });
});

describe("return payment accounting", () => {
  test("mixed return charges add only their cash part to cash", async () => {
    const rows = fixture();
    rows.rentals = [{ ...rows.rentals[0], status: "returned", start_date: "2026-10-25T07:24:00.000Z", returned_at: "2026-10-27T07:24:00.000Z", damage_charge: 400, other_charge: 100, damage_payment_source: "mixed", damage_payment_splits: [{ source: "cash", amount: 200 }, { source: "card", amount: 300 }], deposit: 0, deposit_returned: 0 } as any];
    const shift = await computeShift("lublino", from, to, clientFor(rows));
    expect(shift.returns.amount).toBe(500);
    expect(shift.pay.cash).toBe(200);
    expect(shift.pay.card).toBe(300);
    expect((await computeCashBalance("lublino", clientFor(rows))).balance).toBe(10200);
  });
});

describe("extension note", () => {
  const notes = [
    "тг @samir_vx",
    "[Продление 21.10.2026, 19:01, +7 дн., оплата: QR]",
    "[Продление 29.10.2026, 19:26] +2 дн.; оплата: QR (−0.8%); доплата: 3700 ₽",
  ].join("\n");
  test("reads the current-format note matching the extension time", () => {
    expect(extensionNote(notes, "2026-10-21T16:01:00Z", 7)).toBe("+7 дн., оплата: QR");
  });
  test("reads the legacy-format note", () => {
    expect(extensionNote(notes, "2026-10-29T16:26:00Z", 2)).toBe("+2 дн.; оплата: QR (−0.8%); доплата: 3700 ₽");
  });
  test("falls back to the matching day count when the timestamp differs", () => {
    expect(extensionNote(notes, "2026-10-21T15:00:00Z", 7)).toBe("+7 дн., оплата: QR");
  });
  test("returns null when there is no extension note", () => {
    expect(extensionNote("тг @samir_vx", "2026-10-21T16:01:00Z", 7)).toBeNull();
  });
});

describe("damage withheld from the deposit", () => {
  // Правило действует для возвратов с 21.12.2026 00:00 МСК
  const since = "2026-12-20T21:00:00.000Z";
  const until = "2026-12-21T12:00:00.000Z";
  const returned = (extra: any) => {
    const rows = fixture();
    rows.rentals = [{ ...rows.rentals[0], status: "returned", start_date: "2026-12-19T07:24:00.000Z", returned_at: "2026-12-21T07:24:00.000Z", ...extra } as any];
    return rows;
  };
  test("450 kept from a 2000 deposit is revenue but not new cash", async () => {
    const rows = returned({ deposit_returned: 1550, damage_charge: 450, damage_payment_source: "cash" });
    const shift = await computeShift("lublino", since, until, clientFor(rows));
    expect(shift.revenue).toBe(450);
    expect(shift.pay.cash).toBe(0);
    expect(shift.deposits?.withheld).toEqual({ count: 1, amount: 450 });
    expect(shift.deposits?.returned.amount).toBe(1550);
  });
  test("a charge above the kept deposit adds only the extra payment: 3200 charge, 1000 kept, 2200 by card", async () => {
    const rows = returned({ deposit: 1000, deposit_returned: 0, damage_charge: 1000, other_charge: 2200, damage_payment_source: "card" });
    const shift = await computeShift("lublino", since, until, clientFor(rows));
    expect(shift.revenue).toBe(3200);
    expect(shift.pay.card).toBe(2200);
    expect(shift.pay.cash).toBe(0);
  });
  test("returns before the rule keep the old count, so a reconciled drawer does not move: 10000 - 1550 + 450", async () => {
    const rows = fixture();
    rows.rentals = [{ ...rows.rentals[0], status: "returned", start_date: "2026-10-25T07:24:00.000Z", returned_at: "2026-10-27T07:24:00.000Z", deposit_returned: 1550, damage_charge: 450, damage_payment_source: "cash" } as any];
    expect((await computeCashBalance("lublino", clientFor(rows))).balance).toBe(8900);
    expect(returnCashMoney({ returned_at: "2026-12-19T11:21:27.193+00:00", deposit: 2000, deposit_returned: 0, damage_charge: 2000 })).toEqual({ charge: 2000, fromDeposit: 0, paid: 2000 });
    expect(returnCashMoney({ returned_at: "2026-12-21T06:00:00+00:00", deposit: 2000, deposit_returned: 0, damage_charge: 2000 })).toEqual({ charge: 2000, fromDeposit: 2000, paid: 0 });
  });
});

describe("commission on return charges", () => {
  test("a surcharge paid by card loses 2.3%, by Qr 0.8%", () => {
    expect(returnChargeCommission([{ damage_charge: 1000, damage_payment_source: "card" }])).toBeCloseTo(23);
    expect(returnChargeCommission([{ other_charge: 1000, damage_payment_source: "qr" }])).toBeCloseTo(8);
  });
  test("damage kept from the deposit carries no commission, only the surcharge above it", () => {
    expect(returnChargeCommission([{ damage_charge: 3000, deposit: 2000, deposit_returned: 0, damage_payment_source: "card" }])).toBeCloseTo(23);
    expect(returnChargeCommission([{ damage_charge: 2000, deposit: 2000, deposit_returned: 0, damage_payment_source: "card" }])).toBe(0);
  });
  test("cash surcharges carry no commission", () => {
    expect(returnChargeCommission([{ damage_charge: 1000, damage_payment_source: "cash" }, { damage_charge: 500 }])).toBe(0);
  });
});
