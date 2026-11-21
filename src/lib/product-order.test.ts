/// <reference types="bun" />
import { expect, it } from "bun:test";
import { alphabeticalProducts } from "./product-order";

it("orders warehouse parts alphabetically regardless of their previous manual position", () => {
  const products = [{ name: "Цепь", sort_order: 0 }, { name: "Ниппель", sort_order: 1 }, { name: "Камера", sort_order: 2 }, { name: "Аккумулятор", sort_order: 3 }];
  expect(alphabeticalProducts(products).map(p => p.name)).toEqual(["Аккумулятор", "Камера", "Ниппель", "Цепь"]);
  expect(products[0]?.name).toBe("Цепь");
});

it("ignores letter case and orders numbers naturally", () => {
  expect(alphabeticalProducts([{ name: "камера 10" }, { name: "Камера 2" }, { name: "болт" }]).map(p => p.name)).toEqual(["болт", "Камера 2", "камера 10"]);
});