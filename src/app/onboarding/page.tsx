import { OnboardingForm } from "./OnboardingForm";

export const metadata = { title: "Set up · Macrolog" };

export default function OnboardingPage() {
  return (
    <main
      className="mx-auto w-full max-w-lg px-4 pb-16"
      style={{ paddingTop: "calc(env(safe-area-inset-top) + 24px)" }}
    >
      <h1 className="text-2xl font-semibold tracking-tight">Set your daily targets</h1>
      <p className="mt-1 text-sm text-muted">
        Used only to calculate calories and macros. You can change everything later.
      </p>
      <OnboardingForm />
    </main>
  );
}
