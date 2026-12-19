/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { fetchAllRows, returnChargeTotals } from "./report-data";

const capped = (total: number, cap: number, failAt?: number) => {
  const q: any = {
    order: () => q,
    range: async (from: number, to: number) => {
      if (failAt != null && from >= failAt) return { data: null, error: new Error("Read failed") };
      const end = Math.min(total, to + 1, from + cap);
      return { data: Array.from({ length: Math.max(0, end - from) }, (_, i) => ({ id: from + i })), error: null };
    },
  };
  return q;
};

describe("report data", () => {
  test("a report reads all 1279 repairs, not only the first 1000", async () => {
    expect((await fetchAllRows(capped(1279, 1000))).length).toBe(1279);
  });
  test("a server limit below the page size still returns every row once", async () => {
    const rows = await fetchAllRows<{ id: number }>(capped(1279, 300));
    expect(new Set(rows.map((r) => r.id)).size).toBe(1279);
  });
  test("a failed page is an error, not a smaller total", async () => {
    await expect(fetchAllRows(capped(1279, 1000, 500))).rejects.toThrow("Read failed");
  });
  test("return charges are summed from the contracts returned in the period", () => {
    expect(returnChargeTotals([{ damage_charge: 450, other_charge: 0 }, { damage_charge: 1000, other_charge: 2200 }]))
      .toEqual({ damageTotal: 1450, otherChargeTotal: 2200 });
  });
});
