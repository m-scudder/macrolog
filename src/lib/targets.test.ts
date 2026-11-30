import { describe, expect, it } from "vitest";
import { ageFromBirthDate, bmr, calculateTargets } from "./targets";

describe("bmr (Mifflin-St Jeor)", () => {
  it("matches the published formula", () => {
    // 10*80 + 6.25*180 - 5*30 + 5 = 1780
    expect(bmr({ sex: "male", ageYears: 30, heightCm: 180, weightKg: 80 })).toBe(1780);
    // 10*60 + 6.25*165 - 5*30 - 161 = 1320.25
    expect(bmr({ sex: "female", ageYears: 30, heightCm: 165, weightKg: 60 })).toBeCloseTo(1320.25);
  });
});

describe("calculateTargets", () => {
  const base = {
    sex: "male" as const,
    ageYears: 30,
    heightCm: 180,
    weightKg: 80,
    targetWeightKg: 75,
    activityLevel: "moderate" as const,
  };

  it("applies a deficit for weight loss", () => {
    const t = calculateTargets({ ...base, goal: "lose", paceKgPerWeek: 0.5 });
    // TDEE 1780*1.55 = 2759; deficit 0.5*7700/7 = 550 -> 2209 -> 2210
    expect(t.tdee).toBe(2759);
    expect(t.kcal).toBe(2210);
    expect(t.proteinG).toBe(150);
    expect(t.fatG).toBe(Math.round((2210 * 0.25) / 9));
    // macros add back up to roughly the calorie target
    const fromMacros = t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9;
    expect(Math.abs(fromMacros - t.kcal)).toBeLessThan(10);
  });

  it("never goes below the safety floor", () => {
    const t = calculateTargets({ ...base, weightKg: 50, heightCm: 150, goal: "lose", paceKgPerWeek: 1, activityLevel: "sedentary" });
    expect(t.kcal).toBe(1500);
  });

  it("maintain ignores pace", () => {
    const t = calculateTargets({ ...base, goal: "maintain", paceKgPerWeek: 0.5 });
    expect(t.kcal).toBe(2760);
  });
});

describe("ageFromBirthDate", () => {
  it("counts birthdays correctly", () => {
    expect(ageFromBirthDate("1997-12-01", new Date("2026-11-30T12:00:00"))).toBe(28);
    expect(ageFromBirthDate("1997-11-30", new Date("2026-11-30T12:00:00"))).toBe(29);
  });
});
