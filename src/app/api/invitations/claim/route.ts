import { z } from "zod";
import { apiError, mapDatabaseError, noStoreJson } from "@/lib/auth/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!getSupabaseConfig()) return apiError(503, "SUPABASE_NOT_CONFIGURED", "The UrbanCode data service is not configured yet.");
  let payload: unknown;
  try { payload = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Send a valid invitation token."); }
  const parsed = z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) }).strict().safeParse(payload);
  if (!parsed.success) return apiError(400, "INVALID_TOKEN", "This invitation link is invalid.");
  const supabase = await createClient();
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData.user) return apiError(401, "UNAUTHENTICATED", "Sign in with the invited email address first.");
  const { data, error } = await supabase.rpc("claim_team_invitation", { _token: parsed.data.token });
  if (error) return mapDatabaseError(error);
  return noStoreJson({ data: { role: data.role, status: data.status } });
}
