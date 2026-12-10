/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { rentalBatteryCount } from "./rental-batteries";

describe("issued battery count", () => {
  it("counts two selected batteries even with a saved zero", () => {
    expect(rentalBatteryCount(["28а", "44а"], 0)).toBe(2);
  });
  it("uses the selected set rather than the bike's default count", () => {
    expect(rentalBatteryCount(["28а"], 2)).toBe(1);
  });
  it("preserves manual counts for unnumbered batteries", () => {
    expect(rentalBatteryCount([], "2")).toBe(2);
  });
});