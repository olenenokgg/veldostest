/// <reference types="bun" />
import { expect, it } from "bun:test";
import { canExportCustomer, customerCardData, customerWordBlob } from "./customer-export";

for (const role of ["owner", "boss", "manager"]) it(`allows ${role} to export`, () => expect(canExportCustomer([role])).toBe(true));
it("denies repair masters", () => expect(canExportCustomer(["repair_master"])).toBe(false));
it("denies customers", () => expect(canExportCustomer([])).toBe(false));
const fixture = { customer: { full_name: "Тест" }, rentals: [{ id: "r", contract_number: "201", start_date: "2026-12-01", amount_paid: 100, deposit: 0 }], extensions: [{ rental_id: "r", created_at: "2026-12-02", days: 7, amount: 200 }], swaps: [{ rental_id: "r", created_at: "2026-12-03", from_bike_id: "a", to_bike_id: "b" }], bikes: [{ id: "a", model: "H8", serial_number: "34" }, { id: "b", model: "H10", serial_number: "35" }], repairs: [{ created_at: "2026-12-04", description: "Тормоз", total_override: 300, debt_paid_at: "2026-12-05" }] };
it("preserves extension amounts in the client history", () => {
  expect(customerCardData(fixture).events.find((e) => e.time === "2026-12-02")?.details).toContain("Оплачено за продление: 200 ₽");
});
it("preserves both replacement bicycles in the client history", () => {
  expect(customerCardData(fixture).events.find((e) => e.time === "2026-12-03")?.details).toEqual(["Сдал: H8 №34", "Получил: H10 №35"]);
});
it("preserves repair debt payment amounts in the client history", () => {
  expect(customerCardData(fixture).events.find((e) => e.time === "2026-12-05")?.details).toEqual(["Оплачено: 300 ₽"]);
});
it("creates a nonempty Word package", async () => {
  const blob = await customerWordBlob(fixture);
  expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  expect(Array.from(bytes.slice(0, 4))).toEqual([80, 75, 3, 4]);
  expect(blob.size).toBeGreaterThan(1000);
});