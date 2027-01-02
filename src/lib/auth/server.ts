import { NextResponse } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export type ActiveMembership = {
  id: string;
  organization_id: string;
  role: string;
  status: "active";
};

export type AuthContext = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: { id: string; email?: string };
  membership: ActiveMembership;
};

export type AuthContextResult = { context: AuthContext } | { response: NextResponse };

export function noStoreJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "no-store, max-age=0");
  headers.set("Vary", "Cookie");
  return NextResponse.json(body, { ...init, headers });
}

export function apiError(status: number, code: string, message: string) {
  return noStoreJson({ error: { code, message } }, { status });
}

export async function getAuthenticatedContext(): Promise<AuthContextResult> {
  if (!getSupabaseConfig()) {
    return { response: apiError(503, "SUPABASE_NOT_CONFIGURED", "The UrbanCode data service is not configured yet.") };
  }

  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      return { response: apiError(401, "UNAUTHENTICATED", "Sign in to access UrbanCode data.") };
    }

    const { data: memberships, error: membershipError } = await supabase
      .from("organization_memberships")
      .select("id, organization_id, role, status")
      .eq("user_id", authData.user.id)
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(2);

    if (membershipError) {
      return { response: apiError(500, "MEMBERSHIP_LOOKUP_FAILED", "We could not verify your UrbanCode access. Try again or contact an administrator.") };
    }
    if (!memberships?.length) {
      return { response: apiError(403, "NO_ACTIVE_MEMBERSHIP", "Your account is not linked to an active UrbanCode membership.") };
    }
    if (memberships.length > 1) {
      return { response: apiError(409, "MEMBERSHIP_CONTEXT_REQUIRED", "Your account has access to more than one workspace. Ask an administrator to set your UrbanCode workspace.") };
    }

    const membership = memberships[0] as ActiveMembership;
    return {
      context: {
        supabase,
        user: { id: authData.user.id, email: authData.user.email },
        membership,
      },
    };
  } catch {
    return { response: apiError(503, "AUTH_SERVICE_UNAVAILABLE", "UrbanCode could not verify your access right now. Please try again.") };
  }
}

export function mapDatabaseError(error: { code?: string; message?: string }) {
  if (error.code === "23514" && error.message === "Insufficient authoritative stock for this movement") {
    return apiError(409, "STOCK_RECONCILIATION_REQUIRED", "Server stock cannot cover the reported consumption. Check receipts and quantities before approving. No consumption was posted.");
  }
  if (error.code === "23514" && error.message === "Insufficient stock in the selected store") {
    return apiError(409, "STORE_STOCK_SHORTAGE", "This store does not have enough stock for the requested movement.");
  }
  if (error.code === "23514" && error.message === "Issue action exceeds stock still held on site") {
    return apiError(409, "ISSUE_BALANCE_EXCEEDED", "This amount exceeds the material still held on site. Refresh the issue and check prior use or returns.");
  }
  if (error.code === "23514" && error.message === "Issued material still held is insufficient for this report") {
    return apiError(409, "REPORT_ISSUE_SHORTAGE", "The linked issue no longer holds enough material. Refresh the issue and correct the report before approval.");
  }
  if (error.code === "23514" && error.message === "Choose the outstanding material issue before verifying consumption") {
    return apiError(409, "REPORT_ISSUE_REQUIRED", "This engineer has issued material still held on site. Link the report entry to that issue before approval.");
  }
  if (error.code === "23514" && error.message === "Payment exceeds verified outstanding wages; record excess as an advance") {
    return apiError(409, "ARTISAN_PAYMENT_EXCEEDS_BALANCE", "Payment exceeds verified wages still due. Record money paid before it is earned as an advance.");
  }
  switch (error.code) {
    case "42501":
      return apiError(403, "FORBIDDEN", "You do not have permission to perform this action.");
    case "P0002":
      return apiError(404, "NOT_FOUND", "The requested project or report was not found.");
    case "22023":
    case "23514":
    case "23502":
    case "23503":
    case "22P02":
      return apiError(400, "INVALID_INPUT", "The submitted data is not valid. Review the fields and try again.");
    case "23505":
    case "40001":
    case "55000":
      return apiError(409, "CONFLICT", error.message || "This record changed or already exists. Reload the latest data and resolve the conflict.");
    case "PGRST200":
    case "PGRST201":
    case "PGRST202":
    case "42883":
      return apiError(503, "BACKEND_NOT_READY", "The UrbanCode database is not fully configured yet. Contact an administrator.");
    default:
      return apiError(500, "DATABASE_REQUEST_FAILED", "UrbanCode could not complete this request. Please try again.");
  }
}
