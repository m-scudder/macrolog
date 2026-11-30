import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // Only needed for `drizzle-kit migrate` against Supabase; generating needs no DB.
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
