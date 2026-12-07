import Link from "@/components/link";
import { cx } from "@/components/ui";

export type AssetTab = "mine" | "requests" | "tickets" | "inventory" | "assigned";

/** The tabs across the Assets pages. Inventory and Assigned are for managers and HR. */
export function AssetTabs({ active, manager }: { active: AssetTab; manager: boolean }) {
  const tabs: [AssetTab, string, string][] = [
    ["mine", "My assets", "/assets"],
    ["requests", "Requests", "/asset-requests"],
    ["tickets", "Damage tickets", "/asset-tickets"],
    ...(manager ? [["inventory", "Inventory", "/assets?view=inventory"], ["assigned", "Assigned to employees", "/assets?view=assigned"]] as [AssetTab, string, string][] : []),
  ];
  return (
    <nav className="flex flex-wrap gap-1 border-b border-line text-sm">
      {tabs.map(([k, label, href]) => (
        <Link key={k} href={href} className={cx("-mb-px border-b-2 px-3 py-2 font-medium", active === k ? "border-accent text-accent" : "border-transparent text-ink-2 hover:text-ink")}>{label}</Link>
      ))}
    </nav>
  );
}

/** A picture from the HR file store, or a box icon when there's none. */
export function AssetPhoto({ fileId, alt, className }: { fileId: string | null; alt: string; className?: string }) {
  return fileId
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={`/api/hrm/file/${fileId}`} alt={alt} className={cx("rounded-md border border-line object-cover", className)} />
    : <div className={cx("grid place-items-center rounded-md border border-line bg-surface-2 text-xs text-ink-3", className)}>No photo</div>;
}
