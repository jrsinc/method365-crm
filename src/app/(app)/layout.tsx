import { requireUser, can } from "@/lib/auth/dal";
import { Suspense } from "react";
import { NavProgress } from "@/components/nav-progress";
import { Sidebar } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { PasswordPromptHost } from "@/components/password-prompt";
import { PlainCopy } from "@/components/plain-copy";
import { logout } from "@/lib/auth/login";
import { APP_NAME, APP_VERSION, ENV_LABEL, ROLE_LABELS } from "@/lib/config";
import { hiddenHrefs, roleLabel } from "@/lib/roles";
import { isReviewer, pendingFor } from "@/lib/reviews";
import { getBranding, logoUrl } from "@/lib/branding";
import { all, get, run } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { MODULES, moduleLevel } from "@/lib/roles";
import { hrAdmin } from "@/lib/records";
import { PORTAL_COOKIE, readPortal } from "@/lib/portal";
import { openAttendance } from "@/lib/hrm";
import { canSeeAuditTrail } from "@/lib/hrm-audit";
import { BrowserNotify, HrmTracker } from "@/components/hrm/tracker";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const brand = getBranding();
  const perms = {
    reports: can(user, "reports"),
    bulk: can(user, "bulk"),
    forms: can(user, "forms.manage"),
    admin: can(user, "admin"),
    auditTrail: canSeeAuditTrail(user),
    products: can(user, "products.manage"),
    superAdmin: user.role === "SUPER_ADMIN",
    reviews: isReviewer(user),
  };
  const notices = all<{ id: number; title: string; href: string | null; read: number; created_at: string }>(
    "SELECT id, title, href, read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 60", user.id);
  const portal = readPortal((await cookies()).get(PORTAL_COOKIE)?.value);
  // Everyone can use both portals, unless their access role blocks every HRM module.
  const canSwitch = MODULES.some((m) => m.group === "HRM" && moduleLevel(user.role, m.key) !== "none");

  async function markRead() {
    "use server";
    const u = await requireUser();
    run("UPDATE notifications SET read = 1 WHERE user_id = ?", u.id);
    revalidatePath("/", "layout");
  }

  return (
    <div className="min-h-dvh md:flex">
      <Sidebar perms={perms} appName={APP_NAME} version={APP_VERSION} envLabel={ENV_LABEL} hidden={hiddenHrefs(user.role)} pendingReviews={pendingFor(user)}
        openTickets={user.role === "SUPER_ADMIN" ? (get<{ n: number }>("SELECT COUNT(*) n FROM tickets WHERE status = 'New'")?.n ?? 0) : 0}
        company={{ name: brand.company_name, logo: logoUrl(brand) }} portal={portal} canSwitch={canSwitch} />
      <div className="min-w-0 flex-1">
        <Topbar
          user={{ name: user.name, color: user.avatar_color }}
          roleLabel={roleLabel(user.role)}
          notices={notices}
          canWrite={can(user, "records.write")}
          hrAdmin={hrAdmin(user)}
          portal={canSwitch ? portal : "crm"}
          markRead={markRead}
          logout={logout}
        />
        <Suspense fallback={null}><NavProgress /></Suspense>
        <main className="px-4 py-5 pb-14 md:px-6">{children}</main>
        <PasswordPromptHost />
        {/* While checked in: the location goes to the server once a minute, on every page (CRM too). */}
        <HrmTracker active={!!openAttendance(user.id)} />
        <BrowserNotify lastId={notices[0]?.id ?? 0} />
        <PlainCopy />
      </div>
      {ENV_LABEL && (
        <div className="no-print fixed inset-x-0 bottom-0 z-30 bg-warn px-3 py-1 text-center text-xs font-medium text-white">
          {ENV_LABEL.toUpperCase()} · Sample data only. Don't enter real customer information.
        </div>
      )}
    </div>
  );
}
