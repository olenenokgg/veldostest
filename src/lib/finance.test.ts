/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { commissionFor, paymentFields, paymentParts, splitError } from "./finance";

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
