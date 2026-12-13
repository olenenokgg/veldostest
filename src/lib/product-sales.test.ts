/// <reference types="bun" />
import { expect, it } from "bun:test";
import { saleAmountError, salesSummary } from "./product-sales";

const sale = { quantity: 1, total: 900, unit_price: 900, unit_cost: 500 };
const free = { quantity: 2, total: 0, unit_price: 0, unit_cost: 500 };

it("keeps written-off goods out of sales profit", () => {
  const s = salesSummary([sale, free], [{ qty: 3, product: { cost: 500 } }]);
  expect(s.salesTotal).toBe(900);
  expect(s.salesCost).toBe(500);
  expect(s.salesProfit).toBe(400);
  expect(s.itemsSold).toBe(1);
  expect(s.salesCount).toBe(1);
});

it("reports written-off quantity and cost separately", () => {
  const s = salesSummary([sale, free], [{ qty: 3, product: { cost: 500 } }]);
  expect(s.writtenOffQty).toBe(5);
  expect(s.writtenOffCost).toBe(2500);
});

it("does not let write-offs alone push profit below zero", () => {
  expect(salesSummary([free], [{ qty: 4, product: { cost: 1000 } }]).salesProfit).toBe(0);
});

it("refuses a sale for 0 ₽ and points to write-off", () => {
  expect(saleAmountError(0)).toContain("Списать");
  expect(saleAmountError(900)).toBeNull();
});
