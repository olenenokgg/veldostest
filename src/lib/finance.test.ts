/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { paymentLabelOf, PAYMENT_SOURCES, amountBySource, returnPaymentFields, commissionFor, paymentFields, paymentParts, splitError } from "./finance";

describe("split payments", () => {
  it("splits 4500 into 2000 cash + 2500 card", () => {
    const parts = paymentParts("mixed", [{ source: "cash", amount: 2000 }, { source: "card", amount: 2500 }], 4500);
    expect(parts).toEqual([{ source: "cash", amount: 2000 }, { source: "card", amount: 2500 }]);
  });
  it("charges card commission 2.3% only on the card part", () => {
    expect(commissionFor("mixed", [{ source: "cash", amount: 2000 }, { source: "card", amount: 2500 }], 4500)).toBeCloseTo(57.5);
  });
  it("rejects parts that do not add up to the total", () => {
    expect(splitError("mixed", [{ source: "cash", amount: 2000 }, { source: "card", amount: 2000 }], 4500)).not.toBeNull();
    expect(splitError("mixed", [{ source: "cash", amount: 2000 }, { source: "card", amount: 2500 }], 4500)).toBeNull();
  });
  it("stores a single-source payment without splits", () => {
    expect(paymentFields("qr", [])).toEqual({ payment_source: "qr", payment_splits: [] });
  });
});

describe("return charge payment", () => {
  it("keeps cash and card amounts separate from rental payment", () => {
    const splits = [{ source: "cash", amount: 200 }, { source: "card", amount: 300 }];
    const fields = returnPaymentFields("mixed", splits, 500);
    expect(fields).toEqual({ damage_payment_source: "mixed", damage_payment_splits: splits });
    expect(amountBySource("cash", fields.damage_payment_source, fields.damage_payment_splits, 500)).toBe(200);
    expect(amountBySource("card", fields.damage_payment_source, fields.damage_payment_splits, 500)).toBe(300);
  });
  it("stores non-cash return charges without adding cash", () => {
    const fields = returnPaymentFields("yandex_pro", [], 500);
    expect(fields.damage_payment_source).toBe("yandex_pro");
    expect(amountBySource("cash", fields.damage_payment_source, fields.damage_payment_splits, 500)).toBe(0);
  });
  it("clears payment parts when no return charge is due", () => {
    expect(returnPaymentFields("mixed", [{ source: "cash", amount: 200 }], 0)).toEqual({ damage_payment_source: null, damage_payment_splits: [] });
  });
  it("rejects a mixed return payment with an incorrect total", () => {
    expect(splitError("mixed", [{ source: "cash", amount: 200 }, { source: "card", amount: 200 }], 500)).not.toBeNull();
  });
});

describe("безналичная оплата", () => {
  it("stores a separate method, keeping Yandex Pro available", () => {
    expect(PAYMENT_SOURCES).toContain("bank_transfer");
    expect(PAYMENT_SOURCES).toContain("yandex_pro");
    expect(paymentFields("bank_transfer", [])).toEqual({ payment_source: "bank_transfer", payment_splits: [] });
    expect(paymentLabelOf("bank_transfer")).toBe("Безналичная оплата");
  });
  it("has no commission and adds no cash", () => {
    expect(commissionFor("bank_transfer", [], 4500)).toBe(0);
    expect(amountBySource("cash", "bank_transfer", [], 4500)).toBe(0);
    expect(amountBySource("bank_transfer", "bank_transfer", [], 4500)).toBe(4500);
  });
  it("keeps only the cash part in mixed payments", () => {
    const splits = [{ source: "cash", amount: 2000 }, { source: "bank_transfer", amount: 2500 }];
    expect(amountBySource("cash", "mixed", splits, 4500)).toBe(2000);
    expect(amountBySource("bank_transfer", "mixed", splits, 4500)).toBe(2500);
    expect(commissionFor("mixed", splits, 4500)).toBe(0);
  });
});
