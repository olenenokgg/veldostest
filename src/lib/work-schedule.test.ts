/// <reference types="bun" />
import { expect, it } from "bun:test";
import { canEditSchedule, canViewSchedule, scheduleWeek } from "./work-schedule";

it("allows owners to edit schedules", () => expect(canEditSchedule(["owner"])).toBe(true));
it("allows boss CRM to edit schedules", () => expect(canEditSchedule(["boss"])).toBe(true));
it("allows managers to edit schedules", () => expect(canEditSchedule(["manager"])).toBe(true));
it("allows masters to view but not edit schedules", () => {
  expect(canViewSchedule(["repair_master"])).toBe(true);
  expect(canEditSchedule(["repair_master"])).toBe(false);
});
it("does not grant customer accounts schedule access", () => expect(canViewSchedule([])).toBe(false));
it("keeps weeks Monday through Sunday across year boundaries", () => {
  expect(scheduleWeek("2027-01-01")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
});