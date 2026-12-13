/// <reference types="bun" />
import { expect, it } from "bun:test";
import { loadRentalBikeOptions, rentalBikeOptions } from "./rental-bike-options";

const bike = (id: string, number: string) => ({ id, model: "Wenbox", serial_number: number });

it("starts the repair read before the bike response arrives", async () => {
  let repairsStarted = false;
  const result = await loadRentalBikeOptions(
    async () => {
      await Promise.resolve();
      if (!repairsStarted) throw new Error("Sequential reads delay the list");
      return { data: [bike("34", "34")], error: null };
    },
    async () => { repairsStarted = true; return { data: [], error: null }; },
  );
  expect(result.map((b) => b.id)).toEqual(["34"]);
});

it("keeps ready bikes, blocks only unfinished repairs and sorts numbers naturally", async () => {
  const result = await loadRentalBikeOptions(
    async () => ({ data: [bike("34", "34"), bike("2", "2"), bike("10", "10")], error: null }),
    async () => ({ data: [{ bike_id: "34", status: "completed" }, { bike_id: "10", status: "in_progress" }], error: null }),
  );
  expect(result.map((b) => b.id)).toEqual(["2", "34"]);
});

it("surfaces a failed repair read instead of showing no bikes", async () => {
  const error = new Error("Repair request failed");
  await expect(loadRentalBikeOptions(
    async () => ({ data: [bike("34", "34")], error: null }),
    async () => ({ data: null, error }),
  )).rejects.toThrow("Repair request failed");
});

it("surfaces a failed bicycle read", async () => {
  await expect(loadRentalBikeOptions(
    async () => ({ data: null, error: new Error("Bike request failed") }),
    async () => ({ data: [], error: null }),
  )).rejects.toThrow("Bike request failed");
});

it("does not cache an empty list before the location is ready", () => {
  expect(rentalBikeOptions("staff", [], false).enabled).toBe(false);
  expect(rentalBikeOptions("staff", ["location"], false).enabled).toBe(false);
  expect(rentalBikeOptions("staff", ["location"], true).enabled).toBe(true);
});

it("separates cached lists by employee and complete location scope", () => {
  const first = rentalBikeOptions("staff", ["a"], true).queryKey;
  expect(rentalBikeOptions("other", ["a"], true).queryKey).not.toEqual(first);
  expect(rentalBikeOptions("staff", ["a", "b"], true).queryKey).not.toEqual(first);
  expect(rentalBikeOptions("staff", ["b", "a"], true).queryKey).toEqual(rentalBikeOptions("staff", ["a", "b"], true).queryKey);
});