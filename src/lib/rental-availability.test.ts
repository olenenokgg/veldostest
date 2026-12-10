/// <reference types="bun" />
import { expect, it } from "bun:test";
import { repairBlocksRental } from "./rental-availability";

it("allows issuing a bike after a completed repair", () => {
  expect(repairBlocksRental("completed")).toBe(false);
});
it("blocks a bike with work still in progress", () => {
  expect(repairBlocksRental("in_progress")).toBe(true);
});
it("allows issuing a bike after handover", () => {
  expect(repairBlocksRental("paid_out")).toBe(false);
});