import { describe, expect, it } from "vitest";
import { mockParse } from "./mock";
import { parsedMealSchema } from "./schema";

describe("mock provider", () => {
  it("splits a typical log into dishes and passes schema validation", () => {
    const meal = mockParse("1 cup milk tea, 6 Milk Bikis and a plate of poha");
    expect(parsedMealSchema.safeParse(meal).success).toBe(true);
    expect(meal.dishes.map((d) => d.name)).toEqual(["Milk tea", "Milk Bikis", "Poha"]);
    expect(meal.dishes[1].items[0].grams).toBe(42);
  });

  it("uses explicit grams for single-ingredient foods", () => {
    const meal = mockParse("200 g paneer");
    expect(meal.dishes[0].items[0].grams).toBe(200);
  });

  it("doesn't read a weight as a count for multi-ingredient foods", () => {
    const meal = mockParse("30g whey");
    expect(parsedMealSchema.safeParse(meal).success).toBe(true);
    expect(meal.dishes[0].items.find((i) => i.canonicalName === "whole milk")!.grams).toBe(200);
  });

  it("same text gives the same result (needed for repeat detection)", () => {
    expect(mockParse("2 parathas with curd")).toEqual(mockParse("2 parathas with curd"));
  });
});
