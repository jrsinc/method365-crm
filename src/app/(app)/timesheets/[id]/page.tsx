import { notFound } from "next/navigation";
import { requireModule } from "@/lib/auth/dal";
import { all, get } from "@/lib/db";
import { canDecide } from "@/lib/hr-files";
import { isHr } from "@/lib/hrm";
import { inMyTeam } from "@/lib/records";
import { decideTimesheet } from "@/lib/actions/hrm2";
import { str, type SP } from "@/lib/page-helpers";
import { dateTime } from "@/lib/format";
import { Badge, Button, Card, Label, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";

export const metadata = { title: "Timesheet" };

export default async function TimesheetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireModule("timesheets");
  const t = get<{ id: string; owner_id: string; name: string; date: string; notes: string | null; total_hours: number; status: string; comment: string | null; decided: string | null; decided_at: string | null }>(
    `SELECT t.*, u.name, d.name decided FROM hr_timesheets t JOIN users u ON u.id = t.owner_id LEFT JOIN users d ON d.id = t.decided_by WHERE t.id = ?`, id);
  // The employee, people above them, and HR.
  if (!t || !(t.owner_id === user.id || isHr(user.role) || inMyTeam(user, t.owner_id))) notFound();
  const rows = all<{ id: number; project: string; task: string | null; hours: number; receiving: number | null; outgoing: number | null }>(
    `SELECT r.id, COALESCE(p.name, r.project) project, r.task, r.hours, r.receiving, r.outgoing
       FROM hr_timesheet_rows r LEFT JOIN hr_projects p ON p.id = r.project_id WHERE r.timesheet_id = ? ORDER BY r.id`, id);
  const total = (k: "receiving" | "outgoing") => rows.reduce((s, r) => s + (r[k] ?? 0), 0);
  const decide = t.status === "Submitted" && canDecide(user, t.owner_id);
  return (
    <div className="max-w-5xl space-y-4">
      <PageHeader title={`${t.name}: ${t.date}`} subtitle={<Badge tone={t.status === "Approved" ? "green" : t.status === "Rejected" ? "red" : "blue"}>{t.status}</Badge>}
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/timesheets", label: "Timesheet" }]}
        actions={t.owner_id === user.id && t.status !== "Approved" ? <LinkButton href={`/timesheets/edit?date=${t.date}`}>Edit</LinkButton> : undefined} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <Card pad={false}>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line bg-surface-2 text-left text-xs text-ink-2"><th className="px-4 py-2 font-medium">Project</th><th className="px-4 py-2 font-medium">Task</th><th className="px-4 py-2 text-right font-medium">Hours</th><th className="px-4 py-2 text-right font-medium">No. of receiving</th><th className="px-4 py-2 text-right font-medium">No. of outgoing</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line">
                <td className="px-4 py-2 font-medium">{r.project}</td><td className="px-4 py-2 text-ink-2">{r.task ?? "—"}</td>
                <td className="px-4 py-2 text-right tabular-nums">{r.hours}</td>
                <td className="px-4 py-2 text-right tabular-nums">{r.receiving ?? "—"}</td><td className="px-4 py-2 text-right tabular-nums">{r.outgoing ?? "—"}</td>
              </tr>
            ))}
            <tr className="bg-surface-2"><td colSpan={2} className="px-4 py-2 text-right font-medium">Total</td><td className="px-4 py-2 text-right font-semibold tabular-nums">{t.total_hours}</td>
              <td className="px-4 py-2 text-right font-semibold tabular-nums">{total("receiving")}</td><td className="px-4 py-2 text-right font-semibold tabular-nums">{total("outgoing")}</td></tr>
          </tbody>
        </table>
        {t.notes && <p className="whitespace-pre-line border-t border-line px-4 py-3 text-sm text-ink-2">{t.notes}</p>}
      </Card>
      {t.decided && <Card><p className="text-sm">{t.status} by <b>{t.decided}</b> on {dateTime(t.decided_at)}{t.comment ? `: ${t.comment}` : ""}</p>{t.status === "Approved" && <p className="mt-1 text-xs text-ink-3">Approved timesheets are locked.</p>}</Card>}
      {decide && (
        <Card title="Your decision">
          <form className="space-y-3">
            <div><Label htmlFor="comment">Comment (needed to reject)</Label><Textarea id="comment" name="comment" rows={2} /></div>
            <div className="flex gap-2">
              <Button variant="primary" formAction={decideTimesheet.bind(null, id, "Approved")}>Approve</Button>
              <Button formAction={decideTimesheet.bind(null, id, "Rejected")}>Reject</Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
