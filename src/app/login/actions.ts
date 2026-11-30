"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isAllowedEmail } from "@/lib/supabase/config";
import { createSupabase } from "@/lib/supabase/server";

export type LoginState = { mode: "password" | "link" | "sent"; email?: string; error?: string };

const emailSchema = z.email();
const codeSchema = z.string().regex(/^\d{6,10}$/);
const NOT_ALLOWED = "This email can't sign in to Macrolog.";

function readEmail(form: FormData): { email: string; error?: string } {
  const raw = String(form.get("email") ?? "").trim().toLowerCase();
  if (!emailSchema.safeParse(raw).success) return { email: raw, error: "Enter a valid email address." };
  if (!isAllowedEmail(raw)) return { email: raw, error: NOT_ALLOWED };
  return { email: raw };
}

/** Email + password: works inside the installed iPhone app. */
export async function signInWithPassword(_prev: LoginState, form: FormData): Promise<LoginState> {
  const { email, error: invalid } = readEmail(form);
  if (invalid) return { mode: "password", email, error: invalid };
  const password = String(form.get("password") ?? "");
  if (!password) return { mode: "password", email, error: "Enter your password." };

  const supabase = await createSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const msg =
      error.status === 429 ? "Too many attempts. Wait a minute and try again." : "Wrong email or password.";
    return { mode: "password", email, error: msg };
  }
  redirect("/");
}

async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Emails a one-time sign-in link (and a code, if the Supabase template includes one).
 * The link must be opened in the same browser that asked for it.
 */
export async function sendLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  const { email, error: invalid } = readEmail(form);
  if (invalid) return { mode: "link", email, error: invalid };

  const supabase = await createSupabase();
  // Sign-ups are off: only existing users get an email.
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: `${await siteOrigin()}/auth/callback` },
  });
  if (error) {
    const noAccount =
      error.code === "otp_disabled" ||
      error.code === "signup_disabled" ||
      error.code === "user_not_found" ||
      /signups? not allowed|not found/i.test(error.message);
    const msg = noAccount
      ? NOT_ALLOWED
      : error.status === 429
        ? "Too many emails requested. Wait a minute and try again."
        : "Couldn't send the email. Try again.";
    return { mode: "link", email, error: msg };
  }
  return { mode: "sent", email };
}

/** For emails that carry a code ({{ .Token }} in the Supabase template). */
export async function verifyCode(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "");
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!codeSchema.safeParse(code).success) return { mode: "sent", email, error: "Enter the code from the email." };

  const supabase = await createSupabase();
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
  if (error) return { mode: "sent", email, error: "That code is wrong or has expired." };
  redirect("/");
}

export async function signOut() {
  const supabase = await createSupabase();
  await supabase.auth.signOut();
  redirect("/login");
}

export type PasswordState = { ok?: boolean; error?: string };

export async function setPassword(_prev: PasswordState, form: FormData): Promise<PasswordState> {
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (password.length < 8) return { error: "Use at least 8 characters." };
  if (password !== confirm) return { error: "The two passwords don't match." };

  const supabase = await createSupabase();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { error: "You're signed out. Sign in again first." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: "That's already your password." };
    if (error.code === "weak_password") return { error: "Choose a stronger password." };
    return { error: "Couldn't save the password. Try again." };
  }
  return { ok: true };
}
