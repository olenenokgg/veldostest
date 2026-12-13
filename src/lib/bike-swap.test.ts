/// <reference types="bun" />
import { expect, it } from "bun:test";
import { bikeSwapDocName, bikeSwapOverrides, canSwapBike, swapCandidates } from "./bike-swap";
import { DEFAULT_CONTRACT_BLOCKS, buildBikeSwapDoc } from "./contract-pdf";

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

const swapContract = {
  contractNumber: "201",
  date: new Date(2026, 10, 1),
  customer: { full_name: "Иванов Иван Иванович" },
  bike: { model: "Wenbox", serial_number: "NEW-77", battery_numbers: ["5", "6"] },
  periodDays: 7,
  startDate: new Date(2026, 10, 1),
  endDate: new Date(2026, 10, 8),
  amount: 4000,
  deposit: 2000,
};

it("makes appendix 3 repeat the whole contract text with the new bike", () => {
  const text = JSON.stringify(buildBikeSwapDoc(swapContract, new Date(2026, 11, 14)));
  expect(text).toContain("Приложение №3");
  expect(text).toContain("Договор аренды электрического велосипеда № 201");
  for (const block of DEFAULT_CONTRACT_BLOCKS.filter((b) => b.type !== "ul" && !b.text.includes("{{"))) {
    expect(text).toContain(JSON.stringify(block.text).slice(1, -1));
  }
  expect(text).toContain("NEW-77");
  expect(text).toContain("2 шт. (№ 5, 6)");
  expect(text).toContain("4 000 рублей".replace(" ", "\u00a0"));
});

it("keeps the rental's own contract wording ahead of the location template", () => {
  const overrides = bikeSwapOverrides(
    { contract: { "p1.2": "шаблон" }, introContract: "шаблон", lessor: { name: "ИП Шаблон" } },
    { contract: { "p1.2": "правка аренды" }, bikeBatteryNumbers: ["старый"], rentalPrice: 1 },
  );
  expect(overrides).toEqual({ contract: { "p1.2": "правка аренды" }, introContract: "шаблон", lessor: { name: "ИП Шаблон" } });
});
