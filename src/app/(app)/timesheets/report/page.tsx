import Link from "@/components/link";
import { requireModule } from "@/lib/auth/dal";
import { hrNow, isHr } from "@/lib/hrm";
import { type SP } from "@/lib/page-helpers";
import { tsChoices, tsDays, tsFilter, tsLines, tsSummary, weekStart } from "@/lib/timesheet-report";
import { ReportPdfButton } from "@/components/hrm/report-pdf-button";
import { Badge, Button, Card, Input, Label, LinkButton, PageHeader, Select } from "@/components/ui";

export const metadata = { title: "Timesheet report" };
const SHOWN_LINES = 500;

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const longDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * Weekly timesheet report. Managers see their team, project owners see everyone's time on their projects,
 * Super Admin sees everyone. Export to Excel or PDF.
 */
export default async function TimesheetReport({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("timesheets");
  const f = tsFilter(sp);
  const lines = tsLines(user, f);
  const { people, projects, total } = tsSummary(lines);
  const { people: who, projects: projectList } = tsChoices(user);
  const days = tsDays(f);
  const showDays = days.length <= 14;
  const hr = isHr(user.role);
  const mine = projectList.filter((p) => p.mine);

  const keep = { ...(f.project ? { project: f.project } : {}), ...(f.employee ? { employee: f.employee } : {}), ...(f.approvedOnly ? { status: "approved" } : {}) };
  const qs = (extra: Record<string, string>) => new URLSearchParams({ from: f.from, to: f.to, ...keep, ...extra }).toString();
  const week = (mon: string) => `/timesheets/report?${new URLSearchParams({ ...keep, from: mon, to: addDays(mon, 6) })}`;
  const mon = weekStart(f.from);
  const projectName = f.project ? projectList.find((p) => p.id === f.project)?.name : null;
  const personName = f.employee ? who.find((p) => p.id === f.employee)?.name : null;
  const title = `Timesheet report · ${longDate(f.from)} – ${longDate(f.to)}${projectName ? ` · ${projectName}` : ""}${personName ? ` · ${personName}` : ""}`;
  const scopeNote = hr ? "Everyone." : `You${mine.length ? `, your team and everyone on your projects (${mine.map((p) => p.name).join(", ")})` : " and your team"}.`;

  return (
    <div className="space-y-4">
      <PageHeader title="Timesheet report" subtitle={`Hours, receiving and outgoing by person and project. Showing: ${scopeNote}`}
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/timesheets", label: "Timesheet" }]}
        actions={<>
          <LinkButton size="sm" href={`/api/hrm/timesheets-xlsx?${qs({})}`} prefetch={false}>Export Excel</LinkButton>
          <ReportPdfButton elementId="ts-report" title={title} fileName={`timesheet-report-${f.from}-to-${f.to}.pdf`} />
        </>} />

      <Card>
        <form className="flex flex-wrap items-end gap-3">
          <div><Label htmlFor="from">From</Label><Input id="from" name="from" type="date" defaultValue={f.from} /></div>
          <div><Label htmlFor="to">To</Label><Input id="to" name="to" type="date" defaultValue={f.to} /></div>
          <div>
            <Label htmlFor="project">Project</Label>
            <Select id="project" name="project" defaultValue={f.project ?? ""} className="w-52">
              <option value="">All projects</option>
              {projectList.map((p) => <option key={p.id} value={p.id}>{p.name}{p.status === "Closed" ? " (closed)" : ""}</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="employee">Person</Label>
            <Select id="employee" name="employee" defaultValue={f.employee ?? ""} className="w-48">
              <option value="">Everyone I can see</option>
              {who.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="status">Timesheets</Label>
            <Select id="status" name="status" defaultValue={f.approvedOnly ? "approved" : ""} className="w-48">
              <option value="">Submitted and approved</option>
              <option value="approved">Approved only</option>
            </Select>
          </div>
          <Button type="submit" variant="primary">Show</Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <LinkButton size="sm" variant="ghost" href={week(addDays(mon, -7))}>← Previous week</LinkButton>
          <LinkButton size="sm" variant="ghost" href={week(weekStart(hrNow().day))}>This week</LinkButton>
          <LinkButton size="sm" variant="ghost" href={week(addDays(mon, 7))}>Next week →</LinkButton>
        </div>
      </Card>

      <div id="ts-report" className="space-y-4 bg-surface p-1">
        <h2 className="px-1 text-base font-semibold">{title}</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Card><p className="text-xs text-ink-2">Total hours</p><p className="text-2xl font-semibold tabular-nums">{total.hours}</p></Card>
          <Card><p className="text-xs text-ink-2">No. of receiving</p><p className="text-2xl font-semibold tabular-nums">{total.receiving}</p></Card>
          <Card><p className="text-xs text-ink-2">No. of outgoing</p><p className="text-2xl font-semibold tabular-nums">{total.outgoing}</p></Card>
        </div>

        <Card title={`By person (${people.length})`} pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-xs text-ink-2">
                <tr>
                  <th className="px-3 py-2 font-medium">Person</th>
                  {showDays && days.map((d) => <th key={d} className="px-2 py-2 text-right font-medium whitespace-nowrap">{dayLabel(d)}</th>)}
                  <th className="px-3 py-2 text-right font-medium">Hours</th>
                  <th className="px-3 py-2 text-right font-medium">Receiving</th>
                  <th className="px-3 py-2 text-right font-medium">Outgoing</th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <td className="px-3 py-2 font-medium"><Link href={`/timesheets/report?${qs({ employee: p.id })}`} className="text-accent hover:underline">{p.name}</Link></td>
                    {showDays && days.map((d) => <td key={d} className="px-2 py-2 text-right tabular-nums">{p.byDay[d] ?? <span className="text-ink-3">–</span>}</td>)}
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{p.hours}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{p.receiving}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{p.outgoing}</td>
                  </tr>
                ))}
                {!people.length && <tr><td colSpan={showDays ? days.length + 4 : 4} className="px-3 py-6 text-center text-ink-2">No timesheets in this period.</td></tr>}
              </tbody>
              {people.length > 0 && (
                <tfoot>
                  <tr className="border-t border-line bg-surface-2 font-semibold tabular-nums">
                    <td className="px-3 py-2">Total</td>
                    {showDays && days.map((d) => <td key={d} className="px-2 py-2 text-right">{Math.round(people.reduce((s, p) => s + (p.byDay[d] ?? 0), 0) * 100) / 100 || ""}</td>)}
                    <td className="px-3 py-2 text-right">{total.hours}</td>
                    <td className="px-3 py-2 text-right">{total.receiving}</td>
                    <td className="px-3 py-2 text-right">{total.outgoing}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Card>

        <Card title={`By project (${projects.length})`} pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-xs text-ink-2">
                <tr><th className="px-3 py-2 font-medium">Project</th><th className="px-3 py-2 font-medium">Project owner</th><th className="px-3 py-2 text-right font-medium">People</th>
                  <th className="px-3 py-2 text-right font-medium">Hours</th><th className="px-3 py-2 text-right font-medium">Receiving</th><th className="px-3 py-2 text-right font-medium">Outgoing</th></tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <td className="px-3 py-2 font-medium">{p.id.startsWith("name:") ? p.name : <Link href={`/timesheets/report?${qs({ project: p.id })}`} className="text-accent hover:underline">{p.name}</Link>}</td>
                    <td className="px-3 py-2 text-ink-2">{p.owner ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{p.people}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{p.hours}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{p.receiving}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{p.outgoing}</td>
                  </tr>
                ))}
                {!projects.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-ink-2">No timesheets in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title={`Entries (${lines.length})`} pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-xs text-ink-2">
                <tr><th className="px-3 py-2 font-medium">Date</th><th className="px-3 py-2 font-medium">Person</th><th className="px-3 py-2 font-medium">Project</th><th className="px-3 py-2 font-medium">Task</th>
                  <th className="px-3 py-2 text-right font-medium">Hours</th><th className="px-3 py-2 text-right font-medium">Receiving</th><th className="px-3 py-2 text-right font-medium">Outgoing</th><th className="px-3 py-2 font-medium">Status</th></tr>
              </thead>
              <tbody>
                {lines.slice(0, SHOWN_LINES).map((l, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="px-3 py-2 whitespace-nowrap"><Link href={`/timesheets/${l.timesheet_id}`} className="text-accent hover:underline">{dayLabel(l.date)}</Link></td>
                    <td className="px-3 py-2">{l.employee}</td>
                    <td className="px-3 py-2">{l.project}</td>
                    <td className="px-3 py-2 text-ink-2">{l.task ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.hours}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.receiving ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.outgoing ?? "—"}</td>
                    <td className="px-3 py-2"><Badge tone={l.status === "Approved" ? "green" : "blue"}>{l.status}</Badge></td>
                  </tr>
                ))}
                {!lines.length && <tr><td colSpan={8} className="px-3 py-6 text-center text-ink-2">No timesheets in this period.</td></tr>}
              </tbody>
            </table>
          </div>
          {lines.length > SHOWN_LINES && <p className="border-t border-line px-3 py-2 text-xs text-ink-3">Showing the first {SHOWN_LINES} of {lines.length}. Export to Excel for all of them.</p>}
        </Card>
      </div>
    </div>
  );
}
