/**
 * Supabase Auth is on when both public settings are present. Without them the
 * app runs as a single local dev user (see src/server/auth.ts).
 */
export function supabaseConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

/**
 * ALLOWED_EMAILS (comma-separated) limits who may sign in, on top of sign-ups
 * being off in Supabase. Unset means any existing Supabase user.
 */
export function isAllowedEmail(email: string | undefined | null): boolean {
  const list = process.env.ALLOWED_EMAILS?.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!list?.length) return true;
  return !!email && list.includes(email.trim().toLowerCase());
}

/** Paths that work without a session. */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/auth/callback" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sw.js" ||
    pathname === "/icon.svg" ||
    pathname === "/favicon.ico" ||
    pathname.startsWith("/icons/")
  );
}
