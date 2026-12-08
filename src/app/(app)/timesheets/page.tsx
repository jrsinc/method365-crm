import Link from "@/components/link";
import { requireModule } from "@/lib/auth/dal";
import { all, get } from "@/lib/db";
import { hasReports, hrNow, isHr } from "@/lib/hrm";
import { missingTimesheets } from "@/lib/hrm-reports";
import { TEAM_SQL } from "@/lib/records";
import { str, type SP } from "@/lib/page-helpers";
import { Badge, Card, LinkButton, Notice, PageHeader } from "@/components/ui";

export const metadata = { title: "Timesheet" };
const TONE: Record<string, "blue" | "green" | "red"> = { Submitted: "blue", Approved: "green", Rejected: "red" };

/** My timesheets; for managers also the ones to review and who hasn't submitted today. */
export default async function Timesheets({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("timesheets");
  const { day } = hrNow();
  const hr = isHr(user.role);
  const manager = hr || hasReports(user.id);
  const today = get<{ id: string; status: string; total_hours: number }>("SELECT id, status, total_hours FROM hr_timesheets WHERE owner_id = ? AND date = ?", user.id, day);
  const mine = all<{ id: string; date: string; total_hours: number; status: string; comment: string | null }>(
    "SELECT id, date, total_hours, status, comment FROM hr_timesheets WHERE owner_id = ? ORDER BY date DESC LIMIT 30", user.id);
  const review = manager ? all<{ id: string; date: string; total_hours: number; name: string }>(
    `SELECT t.id, t.date, t.total_hours, u.name FROM hr_timesheets t JOIN users u ON u.id = t.owner_id
      WHERE t.status = 'Submitted' AND t.owner_id <> ?${hr ? "" : ` AND t.owner_id IN (${TEAM_SQL})`} ORDER BY t.date, u.name LIMIT 100`,
    ...(hr ? [user.id] : [user.id, user.id])) : [];
  const missing = manager ? missingTimesheets(user, day, hr) : [];
  return (
    <div className="space-y-4">
      <PageHeader title="Timesheet" subtitle="One timesheet a day: project, task, hours, receiving and outgoing." crumbs={[{ href: "/hrm", label: "Home" }]}
        actions={<><LinkButton href="/timesheets/report">Weekly report</LinkButton><LinkButton variant="primary" href={`/timesheets/edit?date=${day}`}>{today ? (today.status === "Approved" ? "View today's timesheet" : "Edit today's timesheet") : "Fill in today's timesheet"}</LinkButton></>} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      {manager && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={`To review (${review.length})`} pad={false}>
            {review.length ? (
              <ul>{review.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 border-b border-line px-4 py-2 text-sm last:border-0">
                  <Link href={`/timesheets/${t.id}`} className="font-medium text-accent hover:underline">{t.name}</Link>
                  <span className="text-ink-2 tabular-nums">{t.date} · {t.total_hours} h</span>
                </li>))}</ul>
            ) : <p className="p-4 text-sm text-ink-2">Nothing to review.</p>}
          </Card>
          <Card title={`Not submitted today (${missing.length})`} pad={false}>
            {missing.length ? (
              <ul className="flex flex-wrap gap-2 p-4">{missing.map((m) => <li key={m.id}><Badge tone="amber">{m.name}</Badge></li>)}</ul>
            ) : <p className="p-4 text-sm text-ink-2">Everyone has submitted (or is on leave).</p>}
          </Card>
        </div>
      )}
      <Card title="My timesheets" pad={false}>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left text-xs text-ink-2"><th className="px-4 py-2 font-medium">Date</th><th className="px-4 py-2 text-right font-medium">Hours</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 font-medium">Manager&apos;s comment</th></tr></thead>
          <tbody>
            {mine.map((t) => (
              <tr key={t.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                <td className="px-4 py-2"><Link href={`/timesheets/${t.id}`} className="font-medium text-accent hover:underline">{t.date}</Link></td>
                <td className="px-4 py-2 text-right tabular-nums">{t.total_hours}</td>
                <td className="px-4 py-2"><Badge tone={TONE[t.status]}>{t.status}</Badge></td>
                <td className="px-4 py-2 text-ink-2">{t.comment ?? "—"}</td>
              </tr>
            ))}
            {!mine.length && <tr><td colSpan={4} className="px-4 py-6 text-center text-ink-2">No timesheets yet.</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
