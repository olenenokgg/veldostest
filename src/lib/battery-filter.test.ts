import { expect, it } from "bun:test";
import { matchesBatteryFilter } from "./battery-filter";

it("filters free and issued batteries independently", () => {
  const battery = { number: "N9", status: "available", type: "60V21Ah" };
  expect(matchesBatteryFilter(battery, "", "available", "all")).toBe(true);
  expect(matchesBatteryFilter(battery, "", "rented", "all")).toBe(false);
  expect(matchesBatteryFilter({ ...battery, status: "rented" }, "", "rented", "all")).toBe(true);
});

it("combines status, type and exact battery number", () => {
  const battery = { number: "N9", status: "maintenance", type: "60V21Ah" };
  for (const query of ["9", "N9", "№9"]) {
    expect(matchesBatteryFilter(battery, query, "maintenance", "60V21Ah")).toBe(true);
    expect(matchesBatteryFilter({ ...battery, number: "N19" }, query, "maintenance", "60V21Ah")).toBe(false);
  }
  expect(matchesBatteryFilter(battery, "9", "all", "60V30Ah")).toBe(false);
});

it("keeps notes search and includes retired batteries in all statuses", () => {
  const battery = { number: "N19", status: "retired", notes: "Проверить разъём" };
  expect(matchesBatteryFilter(battery, "разъём", "all", "all")).toBe(true);
  expect(matchesBatteryFilter(battery, "", "retired", "all")).toBe(true);
});