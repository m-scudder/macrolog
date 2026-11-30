import "server-only";
import { connection } from "next/server";
import { getDb, schema } from "@/db";

/**
 * v1: a single local development user. Supabase email-code login replaces
 * this before the app is deployed; every caller already passes the returned
 * id into its queries, so nothing else changes.
 */
export const DEV_USER_ID = "00000000-0000-0000-0000-000000000001";

let ensured = false;

export async function getUserId(): Promise<string> {
  // Per-request: never let a user lookup run at build time.
  await connection();

  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEV_USER !== "1") {
    throw new Error("Login is not configured yet. Set up Supabase Auth before deploying.");
  }

  if (!ensured) {
    const db = await getDb();
    await db.insert(schema.users).values({ id: DEV_USER_ID }).onConflictDoNothing();
    ensured = true;
  }
  return DEV_USER_ID;
}
