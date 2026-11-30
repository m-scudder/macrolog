import "server-only";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { isAllowedEmail, supabaseConfig } from "@/lib/supabase/config";
import { createSupabase } from "@/lib/supabase/server";

/**
 * With Supabase configured, the signed-in Supabase user (email + code login).
 * Without it, a single local development user; production refuses to run that way.
 * Every caller passes the returned id into its queries.
 */
export const DEV_USER_ID = "00000000-0000-0000-0000-000000000001";

/** Users whose row we've already made sure of in this server process. */
const ensured = new Set<string>();

async function ensureUser(id: string, email: string | null) {
  if (ensured.has(id)) return;
  const db = await getDb();
  await db.insert(schema.users).values({ id, email }).onConflictDoNothing();
  ensured.add(id);
}

export async function getUserId(): Promise<string> {
  // Per-request: never let a user lookup run at build time.
  await connection();

  if (supabaseConfig()) {
    const supabase = await createSupabase();
    const { data } = await supabase.auth.getClaims();
    const id = data?.claims?.sub;
    const email = typeof data?.claims?.email === "string" ? data.claims.email : null;
    if (!id) redirect("/login");
    if (!isAllowedEmail(email)) redirect("/login?error=not-allowed");
    await ensureUser(id, email);
    return id;
  }

  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEV_USER !== "1") {
    throw new Error("Login is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
  }
  await ensureUser(DEV_USER_ID, null);
  return DEV_USER_ID;
}
