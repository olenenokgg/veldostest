import { expect, it } from "bun:test";
import { matchesBikeSearch } from "./bike-search";

it("finds bike 9 with N, № and bare number without matching other nines", () => {
  for (const query of ["N9", "n 9", "№9", "№ 9", "9", "велосипед N9"]) {
    expect(matchesBikeSearch(query, ["009"])).toBe(true);
    for (const number of ["19", "90", "99", "109"]) {
      expect(matchesBikeSearch(query, [number], ["H9", "+79999999999"])).toBe(false);
    }
  }
});

it("explicit bike number does not match a repair or rental number", () => {
  expect(matchesBikeSearch("N9", ["19"], [], ["9", "РМ-9"])).toBe(false);
  expect(matchesBikeSearch("9", ["19"], [], ["РМ-9"])).toBe(true);
  expect(matchesBikeSearch("9", ["19"], [], ["РМ-19"])).toBe(false);
});

it("keeps text, full phone and explicit record searches", () => {
  expect(matchesBikeSearch("майколин", ["19"], ["Майколин М1"])).toBe(true);
  expect(matchesBikeSearch("79968511620", ["19"], ["+7 (996) 851-16-20"])).toBe(true);
  expect(matchesBikeSearch("РМ-19", ["9"], [], ["РМ-19"])).toBe(true);
  expect(matchesBikeSearch("РМ-19", ["19"], [], ["РМ-20"])).toBe(false);
  expect(matchesBikeSearch("", [null])).toBe(true);
  expect(matchesBikeSearch("N9", [null])).toBe(false);
});