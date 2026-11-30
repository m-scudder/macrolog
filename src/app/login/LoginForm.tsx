"use client";

import { useActionState, useState } from "react";
import { sendLink, signInWithPassword, verifyCode, type LoginState } from "./actions";

const inputCls =
  "w-full rounded-lg border border-line bg-surface px-3 py-2.5 outline-none focus:border-accent";
const buttonCls = "w-full rounded-xl bg-accent py-3.5 font-semibold text-accent-ink disabled:opacity-40";
const linkCls = "w-full py-2 text-sm text-muted underline";

const URL_ERRORS: Record<string, string> = {
  "not-allowed": "This email can't sign in to Macrolog.",
  link: "That sign-in link didn't work. Links work once, for a limited time, in the browser that asked for them.",
};

function EmailField({ value }: { value?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">Email</span>
      <input className={inputCls} name="email" type="email" autoComplete="email" defaultValue={value} required />
    </label>
  );
}

export function LoginForm({ urlError }: { urlError?: string }) {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [pwState, pwAction, signingIn] = useActionState(signInWithPassword, {
    mode: "password",
    error: urlError ? URL_ERRORS[urlError] : undefined,
  } as LoginState);
  const [linkState, linkAction, sending] = useActionState(sendLink, { mode: "link" } as LoginState);
  const [codeState, codeAction, verifying] = useActionState(verifyCode, { mode: "sent" } as LoginState);

  if (mode === "link" && linkState.mode === "sent") {
    return (
      <div className="mt-8 space-y-4 text-sm">
        <p>
          We emailed a sign-in link to <span className="font-medium">{linkState.email}</span>. Open it in{" "}
          <span className="font-medium">this browser</span> (on iPhone, Safari), then set a password in
          Settings so you can sign in from the home-screen app.
        </p>
        <form action={codeAction} className="space-y-3">
          <input type="hidden" name="email" value={linkState.email} />
          <label className="block">
            <span className="mb-1.5 block text-xs text-muted">If the email has a code instead, enter it here</span>
            <input
              className={`${inputCls} tabular tracking-[0.3em]`}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={12}
            />
          </label>
          {codeState.error && <p className="text-danger">{codeState.error}</p>}
          <button type="submit" disabled={verifying} className={buttonCls}>
            {verifying ? "Checking…" : "Sign in with code"}
          </button>
        </form>
        <button type="button" className={linkCls} onClick={() => setMode("password")}>
          Back to password sign-in
        </button>
      </div>
    );
  }

  if (mode === "link") {
    return (
      <form action={linkAction} className="mt-8 space-y-4">
        <EmailField value={linkState.email ?? pwState.email} />
        {linkState.error && <p className="text-sm text-danger">{linkState.error}</p>}
        <button type="submit" disabled={sending} className={buttonCls}>
          {sending ? "Sending…" : "Email me a sign-in link"}
        </button>
        <button type="button" className={linkCls} onClick={() => setMode("password")}>
          Back to password sign-in
        </button>
      </form>
    );
  }

  return (
    <form action={pwAction} className="mt-8 space-y-4">
      <EmailField value={pwState.email} />
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Password</span>
        <input className={inputCls} name="password" type="password" autoComplete="current-password" required />
      </label>
      {pwState.error && <p className="text-sm text-danger">{pwState.error}</p>}
      <button type="submit" disabled={signingIn} className={buttonCls}>
        {signingIn ? "Signing in…" : "Sign in"}
      </button>
      <button type="button" className={linkCls} onClick={() => setMode("link")}>
        No password yet? Email me a sign-in link
      </button>
    </form>
  );
}
