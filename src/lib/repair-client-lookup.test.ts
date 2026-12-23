import { describe, expect, it } from "bun:test";
import { customersByPhone, phoneKey, phoneLikePattern } from "./repair-client-lookup";

const customers = [
  { id: "1", full_name: "Иванов Иван Иванович", phone: "+7 (999) 123-45-67" },
  { id: "2", full_name: "Петров Пётр", phone: "89991234568" },
  { id: "3", full_name: "Иванов Иван Иванович", phone: "+79991234567" },
  { id: "4", full_name: " ", phone: "+79991234567" },
];

describe("подсказка клиента по телефону в ремонте", () => {
  it("находит клиента по полному номеру в любом формате", () => {
    for (const q of ["+79991234567", "89991234567", "9991234567", "8 999 123-45-67"]) {
      expect(customersByPhone(q, customers).map((c) => c.id)).toEqual(["1"]);
    }
  });

  it("не предлагает никого по части номера", () => {
    expect(customersByPhone("999123", customers)).toEqual([]);
    expect(customersByPhone("+7999123456", customers)).toEqual([]);
    expect(customersByPhone("", customers)).toEqual([]);
  });

  it("не путает соседние номера", () => {
    expect(customersByPhone("+79991234568", customers).map((c) => c.id)).toEqual(["2"]);
    expect(customersByPhone("+79991234569", customers)).toEqual([]);
  });

  it("строит шаблон поиска, не зависящий от формата записи", () => {
    expect(phoneKey("+7 (999) 123-45-67")).toBe("9991234567");
    expect(phoneLikePattern("9991234567")).toBe("%9%9%9%1%2%3%4%5%6%7%");
  });
});
