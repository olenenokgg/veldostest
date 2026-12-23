import { expect, it } from "bun:test";
import { rentalDurationDays, rentalEndForDays } from "./rental-dates";

it("changes a seven-day contract to fourteen days and preserves return time", () => {
  const start = "2026-12-23T18:30:00Z";
  expect(rentalDurationDays(start, "2026-12-30T18:30:00Z")).toBe(7);
  const end = rentalEndForDays(start, "14")!;
  expect(end.toISOString()).toBe("2027-01-06T18:30:00.000Z");
  expect(rentalDurationDays(start, end.toISOString())).toBe(14);
});

it("reads the saved duration from dates, not the original seven-day tariff", () => {
  expect(rentalDurationDays("2026-12-23T18:30:00Z", "2027-01-06T18:30:00Z")).toBe(14);
});

it("does not calculate a return date while the day field is empty or invalid", () => {
  for (const days of ["", "0", "-1", "1.5", "wrong"]) {
    expect(rentalEndForDays("2026-12-23T18:30:00Z", days)).toBeNull();
  }
});