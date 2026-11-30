import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in · Macrolog" };

async function Form({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <LoginForm notAllowed={error === "not-allowed"} />;
}

export default function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <main
      className="mx-auto w-full max-w-lg px-4 pb-16"
      style={{ paddingTop: "calc(env(safe-area-inset-top) + 48px)" }}
    >
      <h1 className="text-2xl font-semibold tracking-tight">Macrolog</h1>
      <p className="mt-1 text-sm text-muted">Sign in with a one-time code sent to your email.</p>
      <Suspense fallback={<div className="mt-8 h-40" />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
