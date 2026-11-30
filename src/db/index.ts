import "server-only";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/**
 * DATABASE_URL set   -> Postgres (Supabase) via postgres-js.
 * DATABASE_URL unset -> PGlite, an embedded Postgres stored in .data/pglite,
 *                       migrated automatically on first use. No accounts needed.
 */

/** Both drivers expose the same Postgres query API; type them as one. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

async function createDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const postgres = (await import("postgres")).default;
    // Supabase's transaction pooler doesn't support prepared statements.
    return drizzle(postgres(url, { prepare: false }), { schema }) as unknown as Db;
  }

  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  // PGLITE_DIR=memory:// gives a throwaway database (used by tests).
  const dataDir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite");
  if (!dataDir.startsWith("memory://")) await mkdir(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db as unknown as Db;
}

// One instance per server process (survives dev hot reloads).
const g = globalThis as unknown as { __macrologDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  g.__macrologDb ??= createDb().catch((e) => {
    g.__macrologDb = undefined; // retry on the next request
    throw e;
  });
  return g.__macrologDb;
}

export { schema };
