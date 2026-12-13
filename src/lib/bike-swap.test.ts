/// <reference types="bun" />
import { expect, it } from "bun:test";
import { bikeSwapDocName, canSwapBike, swapCandidates } from "./bike-swap";

it("lets only the owner, CRM boss and manager replace a bike", () => {
  expect(canSwapBike(["owner"])).toBe(true);
  expect(canSwapBike(["boss"])).toBe(true);
  expect(canSwapBike(["manager"])).toBe(true);
  expect(canSwapBike(["repair_master"])).toBe(false);
  expect(canSwapBike([])).toBe(false);
});

it("offers only other bikes of the same rental point", () => {
  const bikes = [
    { id: "current", location_id: "a" },
    { id: "same-point", location_id: "a" },
    { id: "other-point", location_id: "b" },
  ];
  expect(swapCandidates(bikes, "current", "a").map((b) => b.id)).toEqual(["same-point"]);
});

it("names the document as appendix 3 of the contract", () => {
  expect(bikeSwapDocName("201", new Date(2026, 11, 14))).toBe("Приложение3_Замена_велосипеда_201_14.12.2026.pdf");
});
