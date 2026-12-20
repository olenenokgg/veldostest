import { expect, it } from "bun:test";
import { buildSaleContractDoc, type SaleContractData } from "./sale-contract-pdf";

const data: SaleContractData = {
  number: "ТЕСТ", date: "2026-12-20", buyerName: "Тестовый покупатель",
  passportSeries: "", passportIssuedBy: "", passportIssuedDate: "",
  registrationAddress: "", phone: "", email: "", model: "H10", frame: "", motor: "",
  color: "", year: "", equipment: "Зарядное устройство", amount: 50000,
};

it("includes the specified battery in both sale contract and handover act", () => {
  const battery = "60V21Ah, 2 шт., №9 и №19";
  const doc = buildSaleContractDoc({ ...data, battery });
  const text = JSON.stringify(doc);
  expect(text.split(battery).length - 1).toBe(2);
});

it("keeps old contracts without battery data readable without inventing equipment", () => {
  const text = JSON.stringify(buildSaleContractDoc(data));
  expect(text).toContain("Аккумулятор (АКБ)");
  expect(text).not.toContain("60V21Ah");
});