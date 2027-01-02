import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { allowedRolesForPath } from "@/lib/auth/roles";
import { getSupabaseConfig } from "@/lib/supabase/config";

function redirectToLogin(request: NextRequest, reason: "setup_required" | "sign_in" | "forbidden", response?: NextResponse) {
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?reason=${reason}`;
  if (reason === "sign_in") url.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);

  const redirect = NextResponse.redirect(url);
  response?.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

export async function middleware(request: NextRequest) {
  const allowedRoles = allowedRolesForPath(request.nextUrl.pathname);
  const supabaseConfig = getSupabaseConfig();

  if (!supabaseConfig) {
    return allowedRoles ? redirectToLogin(request, "setup_required") : NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseConfig.url, supabaseConfig.publishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  if (!allowedRoles) return response;
  if (claimsError || !claimsData?.claims?.sub) return redirectToLogin(request, "sign_in", response);

  const { data: memberships, error: membershipError } = await supabase
    .from("organization_memberships")
    .select("id, role")
    .eq("user_id", claimsData.claims.sub)
    .eq("status", "active");

  let hasAccess = !membershipError && (memberships ?? []).some((membership) => allowedRoles.includes(membership.role));
  const responsibilities = request.nextUrl.pathname.startsWith("/ops/procurement") ? ["procurement", "storekeeping"]
    : request.nextUrl.pathname.startsWith("/ops/accounting") ? ["accounting"] : [];
  if (!hasAccess && !membershipError && responsibilities.length) {
    const employeeIds = (memberships ?? []).filter((membership) => !["client", "consultant"].includes(membership.role))
      .map((membership) => membership.id);
    if (employeeIds.length) {
      const { data, error } = await supabase.from("project_member_responsibilities")
        .select("project_id").in("membership_id", employeeIds).in("responsibility", responsibilities).limit(1);
      hasAccess = !error && Boolean(data?.length);
    }
  }
  // Secondary roles only open the operations workspace for the project named
  // in the URL. API and database checks still enforce each project action.
  if (!hasAccess && !membershipError && request.nextUrl.pathname.startsWith("/ops")) {
    const projectId = request.nextUrl.searchParams.get("projectId");
    const employeeIds = (memberships ?? [])
      .filter((membership) => !["client", "consultant"].includes(membership.role))
      .map((membership) => membership.id);
    if (projectId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId) && employeeIds.length) {
      const { data, error } = await supabase.from("project_member_roles")
        .select("project_id")
        .eq("project_id", projectId)
        .in("membership_id", employeeIds)
        .in("role", allowedRoles)
        .limit(1);
      hasAccess = !error && Boolean(data?.length);
    }
  }
  if (!hasAccess) return redirectToLogin(request, "forbidden", response);

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
