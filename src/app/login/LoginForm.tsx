"use client";

import { useActionState, useState } from "react";
import { sendCode, verifyCode, type LoginState } from "./actions";

const inputCls =
  "w-full rounded-lg border border-line bg-surface px-3 py-2.5 outline-none focus:border-accent tabular";
const buttonCls = "w-full rounded-xl bg-accent py-3.5 font-semibold text-accent-ink disabled:opacity-40";

export function LoginForm({ notAllowed }: { notAllowed: boolean }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [emailState, emailAction, sending] = useActionState(
    async (prev: LoginState, form: FormData) => {
      const next = await sendCode(prev, form);
      if (next.step === "code") setStep("code");
      return next;
    },
    { step: "email", error: notAllowed ? "This email can't sign in to Macrolog." : undefined } as LoginState,
  );
  const [codeState, codeAction, verifying] = useActionState(verifyCode, { step: "code", email: "" } as LoginState);
  const email = emailState.email ?? "";

  if (step === "code") {
    return (
      <form action={codeAction} className="mt-8 space-y-4">
        <p className="text-sm">
          We emailed a code to <span className="font-medium">{email}</span>.
        </p>
        <input type="hidden" name="email" value={email} />
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Code</span>
          <input
            className={`${inputCls} text-lg tracking-[0.3em]`}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]*"
            maxLength={12}
            required
            autoFocus
          />
        </label>
        {codeState.error && <p className="text-sm text-danger">{codeState.error}</p>}
        <button type="submit" disabled={verifying} className={buttonCls}>
          {verifying ? "Checking…" : "Sign in"}
        </button>
        <button type="button" className="w-full py-2 text-sm text-muted underline" onClick={() => setStep("email")}>
          Use a different email or resend
        </button>
      </form>
    );
  }

  return (
    <form action={emailAction} className="mt-8 space-y-4">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Email</span>
        <input
          className={inputCls}
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={email}
          required
          autoFocus
        />
      </label>
      {emailState.error && <p className="text-sm text-danger">{emailState.error}</p>}
      <button type="submit" disabled={sending} className={buttonCls}>
        {sending ? "Sending…" : "Email me a code"}
      </button>
    </form>
  );
}
