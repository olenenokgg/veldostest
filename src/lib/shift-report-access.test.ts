/// <reference types="bun" />
import { expect, it } from "bun:test";
import { canViewShiftHistory, LYUBLINO_LOCATION_ID } from "./shift-report-access";

it("returns the closed shift archive to the Lyublino manager", () => {
  expect(canViewShiftHistory(false, true, LYUBLINO_LOCATION_ID)).toBe(true);
});

it("does not expand manager history access to other locations", () => {
  expect(canViewShiftHistory(false, true, "b72c3259-d5e1-4020-935e-95cd37403947")).toBe(false);
  expect(canViewShiftHistory(false, true, null)).toBe(false);
});

it("does not give non-staff users history access", () => {
  expect(canViewShiftHistory(false, false, LYUBLINO_LOCATION_ID)).toBe(false);
});

it("preserves owner history access", () => {
  expect(canViewShiftHistory(true, false, "b72c3259-d5e1-4020-935e-95cd37403947")).toBe(true);
});