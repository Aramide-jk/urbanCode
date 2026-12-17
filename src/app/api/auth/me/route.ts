import { NextResponse } from "next/server";
import { getRoleHome } from "@/lib/auth/roles";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}

export async function GET() {
  if (!getSupabaseConfig()) {
    return errorResponse(503, "SUPABASE_NOT_CONFIGURED", "UrbanCode sign-in is not configured yet.");
  }

  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      return errorResponse(401, "UNAUTHENTICATED", "Sign in to access your UrbanCode workspace.");
    }

    const [profileResult, membershipResult] = await Promise.all([
      supabase
        .from("profiles")
        .select("full_name, phone")
        .eq("id", authData.user.id)
        .maybeSingle(),
      supabase
        .from("organization_memberships")
        .select("id, organization_id, role, status")
        .eq("user_id", authData.user.id)
        .eq("status", "active"),
    ]);

    if (profileResult.error || membershipResult.error) {
      return errorResponse(500, "MEMBERSHIP_LOOKUP_FAILED", "We could not load your workspace access. Try again or contact an administrator.");
    }

    if (!membershipResult.data?.length) {
      return errorResponse(403, "NO_ACTIVE_MEMBERSHIP", "Your account is not linked to an active UrbanCode team or project. Contact an administrator.");
    }

    const memberships = membershipResult.data.map((membership) => ({
      id: membership.id,
      organizationId: membership.organization_id,
      role: membership.role,
      home: getRoleHome(membership.role),
    }));

    return NextResponse.json(
      {
        data: {
          id: authData.user.id,
          email: authData.user.email ?? null,
          fullName: profileResult.data?.full_name ?? null,
          phone: profileResult.data?.phone ?? null,
          memberships,
        },
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch {
    return errorResponse(503, "AUTH_SERVICE_UNAVAILABLE", "UrbanCode could not verify your account right now. Please try again.");
  }
}
