/**
 * Daily calorie and macro targets from profile data.
 * BMR: Mifflin-St Jeor. TDEE: BMR x activity multiplier.
 * Goal: +/- 7700 kcal per kg of weekly pace, spread across 7 days.
 * Protein 2 g/kg target weight, fat 25% of kcal, carbs the remainder,
 * fibre 14 g per 1000 kcal.
 */
import type { Nutrients } from "./nutrition";

export type Sex = "male" | "female";
export type Goal = "lose" | "maintain" | "gain";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";

export const ACTIVITY_MULTIPLIER: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const ACTIVITY_LABEL: Record<ActivityLevel, string> = {
  sedentary: "Desk job, little exercise",
  light: "Light exercise 1–3 days a week",
  moderate: "Moderate exercise 3–5 days a week",
  active: "Hard exercise 6–7 days a week",
  very_active: "Physical job or training twice a day",
};

export type ProfileInput = {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  goal: Goal;
  paceKgPerWeek: number;
  activityLevel: ActivityLevel;
};

const KCAL_PER_KG = 7700;
/** Floors so an aggressive pace can't produce an unsafe target. */
const MIN_KCAL: Record<Sex, number> = { male: 1500, female: 1200 };

export function ageFromBirthDate(birthDate: string, today = new Date()): number {
  const b = new Date(birthDate + "T00:00:00");
  let age = today.getFullYear() - b.getFullYear();
  const m = today.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < b.getDate())) age--;
  return age;
}

export function bmr(p: Pick<ProfileInput, "sex" | "ageYears" | "heightCm" | "weightKg">): number {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.ageYears;
  return p.sex === "male" ? base + 5 : base - 161;
}

export function tdee(p: ProfileInput): number {
  return bmr(p) * ACTIVITY_MULTIPLIER[p.activityLevel];
}

export function calculateTargets(p: ProfileInput): Nutrients & { bmr: number; tdee: number } {
  const maintenance = tdee(p);
  const dailyDelta = (p.paceKgPerWeek * KCAL_PER_KG) / 7;
  let kcal =
    p.goal === "lose" ? maintenance - dailyDelta : p.goal === "gain" ? maintenance + dailyDelta : maintenance;
  kcal = Math.max(MIN_KCAL[p.sex], kcal);
  kcal = Math.round(kcal / 10) * 10;

  const proteinG = Math.round(2 * p.targetWeightKg);
  const fatG = Math.round((kcal * 0.25) / 9);
  const carbsG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
  const fibreG = Math.round((kcal / 1000) * 14);

  return { kcal, proteinG, carbsG, fatG, fibreG, bmr: Math.round(bmr(p)), tdee: Math.round(maintenance) };
}
