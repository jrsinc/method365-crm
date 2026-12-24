import { requireUser } from "@/lib/auth/dal";
import { all } from "@/lib/db";
import { isHr, myTeamIds } from "@/lib/hrm";
import { str, type SP } from "@/lib/page-helpers";
import { TEAM_SQL } from "@/lib/records";
import Link from "@/components/link";
import { Avatar, Card, Input, Notice, PageHeader, cx } from "@/components/ui";
import { LocationAssign, activeWorkLocations, checkInLocations } from "@/components/hrm/location-assign";

export const metadata = { title: "Team directory" };

/**
 * Work contact details only: name, designation, department, work email and manager. Never personal details.
 * My team: a team leader also sets where each of their people may check in.
 */
export default async function Directory({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const tab = str(sp, "tab") === "team" ? "team" : "all";
  const q = str(sp, "q").trim().toLowerCase();
  const people = all<{ id: string; name: string; email: string; avatar_color: string; title: string | null; department: string | null; manager: string | null }>(
    `SELECT u.id, u.name, u.email, u.avatar_color, u.job_title title, u.department department, m.name manager
       FROM users u
       LEFT JOIN users m ON m.id = u.manager_id AND m.is_system = 0
      WHERE u.active = 1 AND u.is_system = 0 ORDER BY u.name`);
  // Everyone who reports to me, directly or further down: the people whose check-in location I set.
  const reports = new Set(all<{ id: string }>(TEAM_SQL, user.id).map((r) => r.id));
  const team = new Set([...myTeamIds(user.id), ...reports]);
  const shown = people.filter((p) => (tab === "all" || team.has(p.id)) &&
    (!q || [p.name, p.email, p.title, p.department, p.manager].some((v) => v?.toLowerCase().includes(q))));
  // Check-in locations: team leaders, for their own team only (Super Admin also does this from the Users list).
  const hr = isHr(user.role);
  const placing = tab === "team" && (reports.size > 0 || hr);
  const locations = placing ? activeWorkLocations() : [];
  const placed = placing ? checkInLocations() : new Map<string, string | null>();
  const locName = new Map(locations.map((l) => [l.id, l.name]));
  const tabHref = (t: string) => `/directory?tab=${t}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  return (
    <div className="space-y-4">
      <PageHeader title="Team directory" subtitle={hr ? `${shown.length} people. Click a name to open their HR details.` : `${shown.length} people`} crumbs={[{ href: "/hrm", label: "Home" }]} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-md border border-line bg-surface p-0.5 text-xs font-medium">
          <Link href={tabHref("team")} className={cx("rounded px-2.5 py-1", tab === "team" ? "bg-accent text-accent-ink" : "text-ink-2 hover:text-ink")}>My team</Link>
          <Link href={tabHref("all")} className={cx("rounded px-2.5 py-1", tab === "all" ? "bg-accent text-accent-ink" : "text-ink-2 hover:text-ink")}>Everyone</Link>
        </div>
        <form className="w-full max-w-xs"><input type="hidden" name="tab" value={tab} /><Input name="q" type="search" defaultValue={q} placeholder="Search name, designation, department…" aria-label="Search the directory" /></form>
      </div>
      <Card pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="sticky top-0 bg-surface"><tr className="border-b border-line text-left text-xs text-ink-2">
              <th className="px-4 py-2 font-medium">Name</th><th className="px-4 py-2 font-medium">Designation</th><th className="px-4 py-2 font-medium">Department</th>
              <th className="px-4 py-2 font-medium">Work email</th><th className="px-4 py-2 font-medium">Manager</th>
              {placing && <th className="px-4 py-2 font-medium">Check-in location</th>}
            </tr></thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                  <td className="px-4 py-2"><span className="flex items-center gap-2"><Avatar name={p.name} color={p.avatar_color} size={26} />{hr ? <Link href={`/admin/users/${p.id}`} className="font-medium text-accent hover:underline" title="Open HR details">{p.name}</Link> : <span className="font-medium">{p.name}</span>}</span></td>
                  <td className="px-4 py-2">{p.title ?? "—"}</td>
                  <td className="px-4 py-2">{p.department ?? "—"}</td>
                  <td className="px-4 py-2"><a href={`mailto:${p.email}`} className="text-accent hover:underline">{p.email}</a></td>
                  <td className="px-4 py-2 text-ink-2">{p.manager ?? "—"}</td>
                  {placing && (
                    <td className="px-4 py-1.5">
                      {p.id !== user.id && (reports.has(p.id) || hr)
                        ? <LocationAssign userId={p.id} name={p.name} current={placed.get(p.id) ?? null} locations={locations} returnTo={tabHref("team")} canAnywhere={user.role === "SUPER_ADMIN"} />
                        : <span className="text-ink-2">{placed.get(p.id) === "anywhere" ? "Anywhere" : locName.get(placed.get(p.id) ?? "") ?? "Any work location"}</span>}
                    </td>
                  )}
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={placing ? 6 : 5} className="px-4 py-8 text-center text-ink-2">Nobody matches.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
