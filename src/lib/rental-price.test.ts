/// <reference types="bun" />
import { expect, it } from "bun:test";
import { parseRentalPrice, rentalPrice } from "./rental-price";

it("allows changing the rental price on replacement without changing received payments", () => {
  const rental = { amount_paid: 23100, document_overrides: { rentalPrice: 4000 } };
  expect(rentalPrice(rental, 19800)).toBe(4000);
  expect(rental.amount_paid).toBe(23100);
});

it("keeps the existing 3300 price separate from extensions on legacy rentals", () => {
  expect(rentalPrice({ amount_paid: 23100 }, 19800)).toBe(3300);
});

it("accepts a zero price and rejects blank, negative and invalid prices", () => {
  expect(rentalPrice({ amount_paid: 3300, document_overrides: { rentalPrice: 0 } })).toBe(0);
  expect(parseRentalPrice("0")).toBe(0);
  expect(parseRentalPrice("3500.50")).toBe(3500.5);
  for (const value of ["", "-1", "wrong", "Infinity"]) {
    expect(() => parseRentalPrice(value)).toThrow();
  }
});