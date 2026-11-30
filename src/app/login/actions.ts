"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { isAllowedEmail } from "@/lib/supabase/config";
import { createSupabase } from "@/lib/supabase/server";

export type LoginState =
  | { step: "email"; error?: string; email?: string }
  | { step: "code"; email: string; error?: string };

const emailSchema = z.email();
const codeSchema = z.string().regex(/^\d{6,10}$/);

export async function sendCode(_prev: LoginState, form: FormData): Promise<LoginState> {
  const raw = String(form.get("email") ?? "").trim().toLowerCase();
  const parsed = emailSchema.safeParse(raw);
  if (!parsed.success) return { step: "email", email: raw, error: "Enter a valid email address." };
  const email = parsed.data;
  if (!isAllowedEmail(email)) return { step: "email", email, error: "This email can't sign in to Macrolog." };

  const supabase = await createSupabase();
  // Sign-ups are off: only existing users get a code.
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) {
    const noAccount =
      error.code === "otp_disabled" ||
      error.code === "signup_disabled" ||
      error.code === "user_not_found" ||
      /signups? not allowed|not found/i.test(error.message);
    const msg = noAccount
      ? "This email can't sign in to Macrolog."
      : error.status === 429
        ? "Too many codes requested. Wait a minute and try again."
        : "Couldn't send the code. Try again.";
    return { step: "email", email, error: msg };
  }
  return { step: "code", email };
}

export async function verifyCode(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "");
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!codeSchema.safeParse(code).success) return { step: "code", email, error: "Enter the code from the email." };

  const supabase = await createSupabase();
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
  if (error) return { step: "code", email, error: "That code is wrong or has expired." };
  redirect("/");
}

export async function signOut() {
  const supabase = await createSupabase();
  await supabase.auth.signOut();
  redirect("/login");
}
