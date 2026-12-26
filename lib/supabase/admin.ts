import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseSecretKey, getSupabaseUrl } from "./config";

/**
 * Server-only Supabase client with elevated privileges (bypasses RLS).
 * MUST ONLY be called from Route Handlers / server code after verifying
 * the caller's session and authorization explicitly.
 */
export function createAdminClient(): SupabaseClient {
  if (typeof window !== "undefined") {
    throw new Error("createAdminClient cannot be called in the browser.");
  }
  const url = getSupabaseUrl();
  const secretKey = getSupabaseSecretKey();
  if (!url || !secretKey) {
    throw new Error(
      "Supabase admin client is not configured (missing SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY)."
    );
  }
  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
