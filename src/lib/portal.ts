/**
 * The two portals: CRM and HRM. Each has its own menu, home page, search and notifications; the
 * "Switch to HRM" / "Switch to CRM" button at the bottom of the menu moves between them.
 * Safe to import in the browser (no server code).
 */
export type Portal = "crm" | "hrm";

/** Remembers the portal last used, for pages both portals share (Settings, Search…) and the next sign-in. */
export const PORTAL_COOKIE = "m365_portal";

export const PORTAL_HOME: Record<Portal, string> = { crm: "/dashboard", hrm: "/hrm" };
export const PORTAL_NAME: Record<Portal, string> = { crm: "CRM", hrm: "HRM" };

/** HRM pages. */
export const HRM_PATHS = ["/hrm", "/departments", "/leave-requests", "/holidays", "/attendance", "/work-locations", "/check-in-locations",
  "/availability", "/team-calendar", "/directory", "/my-details", "/face-id", "/timesheets", "/payslips", "/hr-documents", "/expenses", "/leave-policy",
  "/assets", "/asset-requests", "/asset-tickets", "/audit-trail", "/projects", "/training"];

/** Pages both portals use: they keep whichever portal you came from. */
export const SHARED_PATHS = [
  "/settings", "/profile", "/admin", "/access", "/audit-logs", "/search", "/tickets", "/forbidden",
  "/backup", "/branding", "/change-reviews", "/organogram", "/guide", "/medicines",
];

const under = (path: string, list: string[]) => list.some((p) => path === p || path.startsWith(p + "/"));

/** The portal a page belongs to; null for shared pages. Everything that isn't HRM or shared is CRM. */
export function portalOf(path: string): Portal | null {
  const p = path.split(/[?#]/)[0];
  if (under(p, HRM_PATHS)) return "hrm";
  if (under(p, SHARED_PATHS)) return null;
  return "crm";
}

export const readPortal = (v: string | undefined | null): Portal => (v === "hrm" ? "hrm" : "crm");

/** Browser only: remember the portal for a year. */
export function rememberPortal(p: Portal) {
  try { document.cookie = `${PORTAL_COOKIE}=${p}; path=/; max-age=31536000; samesite=lax`; } catch { /* no cookies */ }
}
