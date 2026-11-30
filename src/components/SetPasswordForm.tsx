"use client";

import { useActionState } from "react";
import { setPassword, type PasswordState } from "@/app/login/actions";

const inputCls =
  "w-full rounded-lg border border-line bg-surface px-3 py-2.5 outline-none focus:border-accent";

export function SetPasswordForm() {
  const [state, action, saving] = useActionState(setPassword, {} as PasswordState);
  return (
    <form action={action} className="mt-4 space-y-3 border-t border-line pt-4" id="password">
      <p className="text-xs text-muted">
        Set or change your password. The home-screen app on iPhone signs in with it.
      </p>
      <input className={inputCls} name="password" type="password" autoComplete="new-password" placeholder="New password" minLength={8} required />
      <input className={inputCls} name="confirm" type="password" autoComplete="new-password" placeholder="Repeat it" minLength={8} required />
      {state.error && <p className="text-sm text-danger">{state.error}</p>}
      {state.ok && <p className="text-sm text-accent">Password saved.</p>}
      <button type="submit" disabled={saving} className="w-full rounded-xl border border-line py-2.5 text-sm font-medium disabled:opacity-40">
        {saving ? "Saving…" : "Save password"}
      </button>
    </form>
  );
}
