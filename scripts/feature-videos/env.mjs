import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

export const REPO_ROOT = new URL("../..", import.meta.url).pathname;
export const DEMO_EMAIL = "demo-videos@colibri-finanzas.local";
export const DEMO_DISPLAY_NAME = "Ana Morales";

export function loadLocalEnv() {
  for (const filename of [".env.local", ".env"]) {
    const full = join(REPO_ROOT, filename);
    if (!existsSync(full)) continue;
    const lines = readFileSync(full, "utf8").split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  }
}

export function createDemoAdminClient() {
  loadLocalEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"
    );
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function assertSafeDemoEmail(email) {
  const normalized = String(email ?? "").trim().toLowerCase();
  const owner = String(process.env.BOSQUE_OWNER_EMAIL ?? "")
    .trim()
    .toLowerCase();

  if (normalized !== DEMO_EMAIL) {
    throw new Error(
      `SAFETY ABORT: Expected strict demo email "${DEMO_EMAIL}", got "${normalized}".`
    );
  }
  if (owner && normalized === owner) {
    throw new Error(
      "SAFETY ABORT: Demo email must never match BOSQUE_OWNER_EMAIL."
    );
  }
}
