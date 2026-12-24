"use client";
import Link from "@/components/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cx } from "./ui";
import { Icon } from "./icons";
import { PROVIDED_BY } from "@/lib/config";
import { PORTAL_HOME, PORTAL_NAME, portalOf, rememberPortal, type Portal } from "@/lib/portal";

type Perms = { reports: boolean; bulk: boolean; forms: boolean; admin: boolean; products: boolean; superAdmin: boolean; reviews?: boolean; auditTrail?: boolean };
type Item = { href: string; label: string; icon: string; show?: boolean; match?: string[]; badge?: number };

export function Sidebar({ perms, appName, version, envLabel, hidden = [], pendingReviews = 0, openTickets = 0, company, portal: lastPortal = "crm", canSwitch = true }: {
  perms: Perms; appName: string; version: string; envLabel: string;
  /** The portal last used (cookie): shown on pages both portals share. */
  portal?: Portal;
  /** False when the user's role has no HRM module at all. */
  canSwitch?: boolean;
  /** The customer company's name and logo URL, when set. */
  company?: { name: string; logo: string | null };
  /** Links the user's access role can't open. */
  hidden?: string[];
  /** Edits waiting for this user's review. */
  pendingReviews?: number;
  /** Super Admins: support tickets not yet picked up (status New). */
  openTickets?: number;
}) {
  const path = usePathname();
  const [stored, setStored] = useState<Portal>(lastPortal);
  // HRM pages show the HRM menu, CRM pages the CRM menu; shared pages (Settings, Search…) keep the last one.
  const own = portalOf(path);
  if (own && own !== stored) setStored(own);
  const portal: Portal = own ?? (canSwitch ? stored : "crm");
  const other: Portal = portal === "crm" ? "hrm" : "crm";
  useEffect(() => { if (own) rememberPortal(own); }, [own]);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try { setCollapsed(localStorage.getItem("nav-collapsed") === "1"); } catch {}
  }, []);
  const toggle = () => {
    setCollapsed((c) => {
      try { localStorage.setItem("nav-collapsed", c ? "0" : "1"); } catch {}
      return !c;
    });
  };

  const hrmGroups: { title?: string; items: Item[] }[] = [
    {
      title: "Workspace",
      items: [
        { href: "/hrm", label: "Dashboard", icon: "home" },
        { href: "/availability", label: "Who's available", icon: "users" },
        { href: "/team-calendar", label: "Team calendar", icon: "calendar" },
        { href: "/directory", label: "Team directory", icon: "contact" },
      ],
    },
    {
      title: "Time & attendance",
      items: [
        { href: "/attendance", label: "Attendance", icon: "clock" },
        { href: "/timesheets", label: "Timesheet", icon: "report", match: ["/timesheets"] },
        { href: "/leave-requests", label: "Leave", icon: "calendar" },
        { href: "/holidays", label: "Holidays", icon: "flag" },
      ],
    },
    {
      title: "Records",
      items: [
        { href: "/payslips", label: "Payroll", icon: "dollar" },
        { href: "/hr-documents", label: "Documents", icon: "folder" },
        { href: "/expenses", label: "Expenses", icon: "quote" },
        { href: "/assets", label: "Assets", icon: "box", match: ["/assets", "/asset-requests", "/asset-tickets"] },
        { href: "/training", label: "Playbook training", icon: "check" },
        { href: "/medicines", label: "Medicines training", icon: "file" },
        { href: "/my-details", label: "My details", icon: "file" },
        { href: "/face-id", label: "Face ID", icon: "shield" },
      ],
    },
    {
      title: "Administration",
      items: [
        { href: "/departments", label: "Departments", icon: "building" },
        { href: "/work-locations", label: "Locations", icon: "pin" },
        { href: "/projects", label: "Projects", icon: "folder" },
        { href: "/organogram", label: "Organogram", icon: "grid" },
        { href: "/change-reviews", label: "Edit reviews", icon: "stamp", badge: pendingReviews, show: perms.reviews !== false },
        { href: "/access", label: "Access roles", icon: "shield", show: perms.superAdmin },
        { href: "/audit-trail", label: "Audit trail", icon: "shield", show: !!perms.auditTrail },
        { href: "/settings", label: "Settings", icon: "gear", match: ["/settings", "/admin", "/profile"] },
      ],
    },
    { title: "Help", items: [{ href: "/guide", label: "User guide", icon: "help" }, { href: "/tickets", label: perms.superAdmin ? "Support tickets" : "Raise a ticket", icon: "lifebuoy", badge: openTickets }] },
  ];

  const crmGroups: { title?: string; items: Item[] }[] = [
    {
      items: [
        { href: "/dashboard", label: "Home", icon: "home" },
        { href: "/analytics", label: "Analytics", icon: "chart", show: perms.reports },
        { href: "/reports", label: "Reports", icon: "report", show: perms.reports },
      ],
    },
    {
      title: "Customers",
      items: [
        { href: "/accounts", label: "Accounts", icon: "building" },
        { href: "/contacts", label: "Contacts", icon: "contact" },
        { href: "/leads", label: "Leads", icon: "funnel", match: ["/leads"] },
        { href: "/leads/review-queue", label: "Web form review", icon: "inbox", show: perms.forms },
      ],
    },
    {
      title: "Sales",
      items: [
        { href: "/opportunities", label: "Opportunities", icon: "target", match: ["/opportunities", "/pipeline"] },
        { href: "/quotes", label: "Quotes", icon: "quote" },
        { href: "/sales-orders", label: "Sales orders", icon: "truck" },
        { href: "/purchase-orders", label: "Purchase orders", icon: "box" },
        { href: "/pricing", label: "Pricing", icon: "tag", match: ["/pricing", "/price-books", "/price-entries", "/contracts", "/margin-floors"] },
        { href: "/catalogue", label: "Product Master", icon: "box" },
        { href: "/cases", label: "Cases", icon: "lifebuoy" },
        { href: "/campaigns", label: "Campaigns", icon: "megaphone" },
        { href: "/approvals", label: "Approvals", icon: "stamp" },
        { href: "/forecast", label: "Forecast", icon: "trend" },
        { href: "/sourcing", label: "Sourcing", icon: "truck" },
        { href: "/suppliers", label: "Suppliers", icon: "box", match: ["/suppliers", "/supplier-prices"] },
      ],
    },
    {
      title: "Activity",
      items: [
        { href: "/task-board", label: "Tasks", icon: "check", match: ["/task-board", "/tasks"] },
        { href: "/activities", label: "Activities", icon: "report", match: ["/activities"] },
        { href: "/calendar", label: "Calendar", icon: "calendar" },
        { href: "/outlook", label: "Outlook", icon: "mail" },
      ],
    },
    {
      title: "Team",
      items: [
        { href: "/organogram", label: "Organogram", icon: "users" },
        { href: "/change-reviews", label: "Edit reviews", icon: "stamp", badge: pendingReviews, show: perms.reviews !== false },
        { href: "/access", label: "Access roles", icon: "shield", show: perms.superAdmin },
      ],
    },
    {
      title: "Admin",
      items: [
        { href: "/documents", label: "Documents", icon: "file" },
        { href: "/import", label: "Import", icon: "upload", show: perms.bulk },
        { href: "/migration", label: "Migration", icon: "database", show: perms.admin },
        { href: "/branding", label: "Company branding", icon: "building", show: perms.superAdmin },
        { href: "/outlook-addin", label: "Outlook add-in", icon: "mail", show: perms.superAdmin },
        { href: "/backup", label: "Backup & restore", icon: "database", show: perms.superAdmin },
        { href: "/audit-logs", label: "Audit Logs", icon: "shield", show: perms.admin },
        { href: "/admin/deleted", label: "Deleted records", icon: "trash", show: perms.superAdmin },
        { href: "/settings", label: "Settings", icon: "gear", match: ["/settings", "/admin", "/profile", "/forms"] },
      ],
    },
    {
      title: "Help",
      items: [
        { href: "/medicines", label: "Medicines training", icon: "file" },
        { href: "/guide", label: "User guide", icon: "help" },
        { href: "/tickets", label: perms.superAdmin ? "Support tickets" : "Raise a ticket", icon: "lifebuoy", badge: openTickets },
      ],
    },
  ];

  const groups = portal === "hrm" ? hrmGroups : crmGroups;

  const isActive = (it: Item) => {
    if (it.href === "/leads") return path === "/leads" || (path.startsWith("/leads/") && !path.startsWith("/leads/review-queue"));
    return (it.match ?? [it.href]).some((m) => path === m || path.startsWith(m + "/"));
  };

  return (
    <div className={cx("no-print bg-nav text-nav-ink md:sticky md:top-0 md:h-dvh", collapsed ? "md:w-[64px]" : "md:w-[232px]")}>
      <aside className="flex h-full flex-col">
        <div className={cx("flex shrink-0 items-center justify-between gap-2 px-4", company?.logo && !collapsed ? "py-3" : "h-14")}>
          <Link href={PORTAL_HOME[portal]} className="min-w-0 font-semibold text-white" title={company?.logo ? `${company.name || "Company"} · ${PROVIDED_BY}` : appName}>
            {company?.logo ? (
              // The customer company's logo (Company branding), on white so any logo reads on the dark menu,
              // with the Method365 credit under it.
              <>
                <span className={cx("grid h-9 place-items-center overflow-hidden rounded-md bg-white px-1.5", collapsed ? "w-8" : "max-w-[184px]")}>
                  <img src={company.logo} alt={`${company.name || "Company"} logo`} className="max-h-7 max-w-full object-contain" />
                </span>
                {!collapsed && (
                  <span className="mt-1 flex items-center gap-1 text-[10px] font-normal text-nav-muted">
                    {PROVIDED_BY}
                    <img src="/brand/method365-mark-light.png" alt="" className="h-3.5 w-3.5" />
                  </span>
                )}
              </>
            ) : collapsed ? (
              <img src="/brand/method365-mark-light.png" alt={appName} className="h-8 w-8" />
            ) : (
              // No company logo yet: Method365's own logo, the light version for the dark menu.
              <img src="/brand/method365-logo-light.png" alt={appName} className="h-8 w-auto" />
            )}
          </Link>
          <button className="rounded-md p-1.5 text-nav-ink hover:bg-white/10 md:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Menu">
            <Icon name="menu" />
          </button>
        </div>
        <nav className={cx("min-h-0 flex-1 overflow-y-auto px-2 pb-3", open ? "block" : "hidden md:block")} onClick={() => setOpen(false)} aria-label={`${PORTAL_NAME[portal]} menu`}>
          {groups.map((g, i) => {
            const items = g.items.filter((it) => it.show !== false && !hidden.includes(it.href));
            if (!items.length) return null;
            return (
              <div key={i} className="mt-3 first:mt-1">
                {g.title && !collapsed && <p className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-nav-muted">{g.title}</p>}
                {g.title && collapsed && <div className="mx-3 mb-2 border-t border-white/10" />}
                {items.map((it) => {
                  const active = isActive(it);
                  return (
                    <Link
                      key={it.href}
                      href={it.href}
                      title={collapsed ? it.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cx(
                        "my-px flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px]",
                        active ? "bg-white font-semibold text-nav" : "text-nav-ink hover:bg-white/10 hover:text-white",
                        collapsed && "justify-center px-0",
                      )}
                    >
                      <Icon name={it.icon} size={16} className="shrink-0" />
                      {!collapsed && <span className="truncate">{it.label}</span>}
                      {!!it.badge && <span className={cx("rounded-full bg-nav-accent px-1.5 text-[10px] font-semibold leading-4 text-white", collapsed ? "absolute ml-6 -mt-4" : "ml-auto")}>{it.badge}</span>}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
        {canSwitch && (
          // Moves to the other portal's home page; its menu, search and notifications replace this one's.
          <div className={cx("shrink-0 border-t border-white/10 px-2 py-2", open ? "block" : "hidden md:block")}>
            <Link
              href={PORTAL_HOME[other]}
              onClick={() => { rememberPortal(other); setStored(other); setOpen(false); }}
              title={collapsed ? `Switch to ${PORTAL_NAME[other]}` : undefined}
              aria-label={`Switch to ${PORTAL_NAME[other]}`}
              className={cx(
                "flex items-center gap-2.5 rounded-md border border-white/20 px-2.5 py-2 text-[13px] font-medium text-white hover:bg-white/10",
                collapsed && "justify-center px-0",
              )}
            >
              <Icon name="swap" size={16} className="shrink-0" />
              {!collapsed && <span className="truncate">Switch to {PORTAL_NAME[other]}</span>}
            </Link>
          </div>
        )}
        <div className="hidden shrink-0 items-center gap-2 border-t border-white/10 px-4 py-3 text-[11px] text-nav-muted md:flex">
          <button onClick={toggle} className="rounded p-1 hover:bg-white/10 hover:text-white" aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}>
            <Icon name="panel" size={15} />
          </button>
          {!collapsed && <span className="truncate">{PORTAL_NAME[portal]} • {envLabel ? `${envLabel} • ` : ""}{version}</span>}
        </div>
      </aside>
    </div>
  );
}
