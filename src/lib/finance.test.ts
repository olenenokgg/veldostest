/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { amountBySource, returnPaymentFields, commissionFor, paymentFields, paymentParts, splitError } from "./finance";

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
