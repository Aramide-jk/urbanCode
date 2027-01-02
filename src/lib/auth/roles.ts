export const roleHome: Record<string, string> = {
  super_admin: "/admin/overview",
  project_manager: "/admin/projects",
  site_manager: "/ops/site-diary",
  site_engineer: "/ops/site-diary",
  storekeeper: "/ops/inventory",
  architect: "/ops/drawings",
  structural_engineer: "/ops/drawings",
  quantity_surveyor: "/ops/qs-valuations",
  procurement_officer: "/ops/procurement",
  accountant: "/ops/accounting",
  client: "/client/dashboard",
  consultant: "/client/documents",
};

export function getRoleHome(role: string) {
  return roleHome[role] ?? null;
}

export function allowedRolesForPath(pathname: string): string[] | null {
  if (pathname.startsWith("/admin/overview")) return ["super_admin"];
  if (pathname.startsWith("/admin/team-permissions") || pathname.startsWith("/admin/portfolio-cms")) {
    return ["super_admin"];
  }
  if (pathname.startsWith("/admin")) return ["super_admin", "project_manager"];
  if (pathname.startsWith("/client")) return ["client", "consultant"];
  if (pathname.startsWith("/ops/inventory")) return ["super_admin", "project_manager", "storekeeper"];
  if (pathname.startsWith("/ops/procurement")) return ["super_admin", "project_manager", "procurement_officer", "storekeeper"];
  if (pathname.startsWith("/ops/accounting")) return ["super_admin", "project_manager", "accountant"];
  if (pathname.startsWith("/ops/drawings")) {
    return ["super_admin", "project_manager", "architect", "structural_engineer"];
  }
  if (pathname.startsWith("/ops/qs-valuations")) {
    return ["super_admin", "project_manager", "quantity_surveyor"];
  }
  if (pathname.startsWith("/ops/site-diary")) {
    return ["super_admin", "project_manager", "site_manager", "site_engineer"];
  }
  if (pathname.startsWith("/ops/issues")) {
    return ["super_admin", "project_manager", "site_manager", "site_engineer"];
  }
  if (pathname.startsWith("/ops/artisans")) {
    return ["super_admin", "project_manager", "site_manager", "site_engineer"];
  }
  if (pathname.startsWith("/ops")) return ["super_admin", "project_manager"];
  return null;
}

export function roleCanAccessPath(role: string, pathname: string) {
  const allowedRoles = allowedRolesForPath(pathname);
  if (!pathname.startsWith("//") && (pathname.startsWith("/ops/procurement") || pathname.startsWith("/ops/accounting"))
    && !["client", "consultant"].includes(role) && role in roleHome) return true;
  return pathname.startsWith("/") && !pathname.startsWith("//") && Boolean(allowedRoles?.includes(role));
}
