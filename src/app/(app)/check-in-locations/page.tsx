import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { all } from "@/lib/db";
import { isHr } from "@/lib/hrm";
import { str, type SP } from "@/lib/page-helpers";
import { assignLocationBulk } from "@/lib/actions/check-in-location";
import { activeWorkLocations, checkInLocations } from "@/components/hrm/location-assign";
import { ANYWHERE, ANYWHERE_LABEL } from "@/lib/hrm-config";
import { TickHelper } from "@/components/hrm/tick-helper";
import { Avatar, Badge, Button, Card, Label, LinkButton, Notice, PageHeader, Select } from "@/components/ui";

export const metadata = { title: "Set check-in locations" };

/** Location colours, so it's easy to see who checks in where. */
const TONES = ["bg-sky-100 text-sky-900 dark:bg-sky-900/50 dark:text-sky-200", "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-200",
  "bg-violet-100 text-violet-900 dark:bg-violet-900/50 dark:text-violet-200", "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200",
  "bg-rose-100 text-rose-900 dark:bg-rose-900/50 dark:text-rose-200", "bg-teal-100 text-teal-900 dark:bg-teal-900/50 dark:text-teal-200"];

/** HR: choose a work location and apply it to everyone, people with none yet, a department, or the people ticked. */
export default async function CheckInLocations({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!isHr(user.role)) redirect("/hrm");
  const locations = activeWorkLocations();
  const tone = new Map(locations.map((l, i) => [l.id, TONES[i % TONES.length]]));
  const name = new Map(locations.map((l) => [l.id, l.name]));
  const placed = checkInLocations();
  const people = all<{ id: string; name: string; department: string | null; job_title: string | null; avatar_color: string }>(
    "SELECT id, name, department, job_title, avatar_color FROM users WHERE active = 1 AND is_system = 0 ORDER BY name");
  const departments = [...new Set(people.map((p) => (p.department ?? "").trim()).filter(Boolean))].sort();
  const unset = people.filter((p) => !placed.get(p.id)).length;
  const superAdmin = user.role === "SUPER_ADMIN";
  const anywhere = people.filter((p) => placed.get(p.id) === ANYWHERE).length;
  const counts = locations.map((l) => ({ ...l, n: people.filter((p) => placed.get(p.id) === l.id).length }));

  return (
    <div className="max-w-5xl space-y-4">
      <PageHeader title="Set check-in locations" subtitle="Choose where people may check in. Set it for everyone at once, a department, or the people you tick."
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/work-locations", label: "Locations" }]}
        actions={<LinkButton href="/work-locations/new">Add a location</LinkButton>} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}

      <div className="flex flex-wrap gap-2 text-sm">
        <span className="rounded-lg border border-line bg-surface px-3 py-1.5"><b>{unset}</b> <span className="text-ink-2">at any work location</span></span>
        <span className="rounded-lg border border-line bg-surface px-3 py-1.5"><b>{anywhere}</b> <span className="text-ink-2">anywhere</span></span>
        {counts.map((l) => <span key={l.id} className={`rounded-lg px-3 py-1.5 ${tone.get(l.id)}`}><b>{l.n}</b> at {l.name}</span>)}
      </div>

      {!locations.length ? (
        <Notice tone="amber">There are no work locations yet. <a href="/work-locations/new" className="font-medium underline">Add one</a> first; you can find it on the map.</Notice>
      ) : (
        <form id="bulk-loc" action={assignLocationBulk} data-confirm-password="Enter your password to change where these people check in." className="space-y-4">
          <Card title="1. Location">
            <div className="max-w-sm">
              <Label htmlFor="location_id" required>People will check in at</Label>
              <Select id="location_id" name="location_id" defaultValue={locations[0].id}>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                <option value="">Any work location</option>
                {superAdmin && <option value={ANYWHERE}>{ANYWHERE_LABEL}</option>}
              </Select>
              {superAdmin && <p className="mt-1 text-xs text-ink-3">Anywhere: check in from home or any other place, on any day and at any time, without a work from home request. The location is still recorded. Set the person&apos;s work location first: it decides their holidays and working week.</p>}
            </div>
          </Card>
          <Card title="2. Who">
            <div className="space-y-2 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="scope" value="all" defaultChecked /> Everyone ({people.length} people)</label>
              <label className="flex items-center gap-2"><input type="radio" name="scope" value="unset" /> Only people who don&apos;t have a location yet ({unset})</label>
              <label className="flex flex-wrap items-center gap-2"><input type="radio" name="scope" value="department" disabled={!departments.length} /> Everyone in department
                <Select name="department" aria-label="Department" className="w-48" disabled={!departments.length} data-scope="department">
                  {departments.length ? departments.map((d) => <option key={d}>{d}</option>) : <option value="">No departments set on users</option>}
                </Select>
              </label>
              <label className="flex items-center gap-2"><input type="radio" name="scope" value="selected" /> Only the people I tick below</label>
            </div>
          </Card>
          <Card pad={false}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-line text-left text-xs text-ink-2">
                  <th className="w-10 px-3 py-2"><input type="checkbox" data-tick-all aria-label="Tick everyone" /></th>
                  <th className="px-3 py-2 font-medium">Person</th><th className="px-3 py-2 font-medium">Department</th><th className="px-3 py-2 font-medium">Checks in at now</th>
                </tr></thead>
                <tbody>
                  {people.map((p) => {
                    const at = placed.get(p.id) ?? null;
                    return (
                      <tr key={p.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                        <td className="px-3 py-2"><input type="checkbox" name="user_ids" value={p.id} aria-label={`Tick ${p.name}`} /></td>
                        <td className="px-3 py-2"><span className="flex items-center gap-2"><Avatar name={p.name} color={p.avatar_color} size={24} /><span><span className="font-medium">{p.name}</span>{p.job_title && <span className="block text-xs text-ink-3">{p.job_title}</span>}</span></span></td>
                        <td className="px-3 py-2 text-ink-2">{p.department || "—"}</td>
                        <td className="px-3 py-2">{at && name.has(at) ? <span className={`rounded px-2 py-0.5 text-xs font-medium ${tone.get(at)}`}>{name.get(at)}</span> : at === ANYWHERE ? <Badge tone="green">Anywhere</Badge> : <Badge>Any work location</Badge>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary">Apply</Button>
            <span className="text-xs text-ink-3">People are told in the app when their location changes. The change is recorded in the audit trail.</span>
          </div>
          <TickHelper formId="bulk-loc" />
        </form>
      )}
    </div>
  );
}
