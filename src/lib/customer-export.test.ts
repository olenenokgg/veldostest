/// <reference types="bun" />
import { expect, it } from "bun:test";
import * as XLSX from "xlsx";
import { canExportCustomer, customerWorkbook } from "./customer-export";

for (const role of ["owner", "boss", "manager"]) it(`allows ${role} to export`, () => expect(canExportCustomer([role])).toBe(true));
it("denies repair masters", () => expect(canExportCustomer(["repair_master"])).toBe(false));
it("denies customers", () => expect(canExportCustomer([])).toBe(false));
it("includes rentals, extensions, swaps and repair debt on one worksheet", () => {
  const wb = customerWorkbook({ customer: { full_name: "Тест" }, rentals: [{ id: "r", contract_number: "201", start_date: "2026-12-01", amount_paid: 100, deposit: 0 }], extensions: [{ rental_id: "r", created_at: "2026-12-02", days: 7, amount: 200 }], swaps: [{ rental_id: "r", created_at: "2026-12-03", from_bike_id: "a", to_bike_id: "b" }], bikes: [{ id: "a", model: "H8", serial_number: "34" }, { id: "b", model: "H10", serial_number: "35" }], repairs: [{ created_at: "2026-12-04", description: "Тормоз", total_override: 300, debt_paid_at: "2026-12-05" }] });
  expect(wb.SheetNames).toEqual(["Карточка клиента"]);
  const sheet = wb.Sheets['Карточка клиента'];
  if (!sheet) throw new Error("Missing sheet");
  const rows = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1 });
  expect(rows.filter((r) => r[1] === "Продление")[0]?.[4]).toBe(200);
  expect(rows.filter((r) => r[1] === "Замена велосипеда")[0]?.[3]).toBe("H8 · №34 → H10 · №35");
  expect(rows.filter((r) => r[1] === "Оплата долга")[0]?.[4]).toBe(300);
});