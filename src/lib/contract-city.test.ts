/// <reference types="bun" />
import { expect, it } from "bun:test";
import { contractCityLine } from "./contract-city";

it("shows the location's city in the document header", () => {
  expect(contractCityLine("Чебоксары")).toBe("г. Чебоксары");
});

it("falls back to Москва only when the location has no city", () => {
  expect(contractCityLine(undefined)).toBe("г. Москва");
  expect(contractCityLine("")).toBe("г. Москва");
});
