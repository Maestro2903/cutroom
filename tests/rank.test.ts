import { expect, it } from "vitest";
import { rank } from "@/lib/rank";

it("puts the start of a name before the middle, and drops what doesn't match", () => {
  const names = ["old monaco cut", "Monaco race", "harbour"];
  expect(names.filter((n) => rank(n, "mon")).sort((a, b) => rank(b, "mon") - rank(a, "mon"))).toEqual(["Monaco race", "old monaco cut"]);
});
it("needs every word, in any order", () => {
  expect(rank("Monaco race film", "film mon")).toBeGreaterThan(0);
  expect(rank("Monaco race film", "film boat")).toBe(0);
});
it("forgives missing letters, and odd characters", () => {
  expect(rank("maestro-monaco-edit", "mncedt")).toBeGreaterThan(0);
  expect(rank("anything", "(((")).toBe(0);
  expect(rank("anything", "\\d+")).toBe(0);
});
