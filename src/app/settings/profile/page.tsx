import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { OnboardingForm } from "@/app/onboarding/OnboardingForm";
import { localDate } from "@/lib/repeats";
import { getUserId } from "@/server/auth";
import { getProfile, getTargets, getUser } from "@/server/queries";

export const metadata = { title: "Profile · Macrolog" };

export default function ProfilePage() {
  return (
    <main
      className="mx-auto w-full max-w-lg px-4 pb-16"
      style={{ paddingTop: "calc(env(safe-area-inset-top) + 16px)" }}
    >
      <Link href="/settings" className="text-sm text-muted">
        ← Settings
      </Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">Profile and targets</h1>
      <p className="mt-1 text-sm text-muted">New targets apply from today. Past days keep the targets they had.</p>
      <Suspense fallback={<div className="mt-8 h-96 rounded-2xl bg-surface-2" aria-busy="true" />}>
        <ProfileForm />
      </Suspense>
    </main>
  );
}

async function ProfileForm() {
  const userId = await getUserId();
  const [user, profile] = await Promise.all([getUser(userId), getProfile(userId)]);
  if (!profile) redirect("/onboarding");
  const targets = await getTargets(userId, localDate(new Date(), user?.timezone ?? "UTC"));

  return (
    <OnboardingForm
      returnTo="/settings"
      submitLabel="Save changes"
      initial={{
        sex: profile.sex,
        birthDate: profile.birthDate,
        heightCm: profile.heightCm,
        weightKg: profile.weightKg,
        targetWeightKg: profile.targetWeightKg,
        goal: profile.goal,
        paceKgPerWeek: profile.paceKgPerWeek,
        activityLevel: profile.activityLevel,
        manualTargets:
          targets?.source === "manual"
            ? {
                kcal: targets.kcal,
                proteinG: targets.proteinG,
                carbsG: targets.carbsG,
                fatG: targets.fatG,
                fibreG: targets.fibreG,
              }
            : undefined,
      }}
    />
  );
}
