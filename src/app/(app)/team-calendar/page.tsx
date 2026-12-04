import Link from "@/components/link";
import { requireUser } from "@/lib/auth/dal";
import { all } from "@/lib/db";
import { hrNow, isHr, myTeamIds } from "@/lib/hrm";
import { TEAM_SQL } from "@/lib/records";
import { str, type SP } from "@/lib/page-helpers";
import { Card, LinkButton, PageHeader, cx } from "@/components/ui";

export const metadata = { title: "Team calendar" };

const TYPE_TONE: Record<string, string> = {
  "Paid leave": "bg-sky-100 text-sky-900 dark:bg-sky-900/50 dark:text-sky-200",
  "Sick leave": "bg-rose-100 text-rose-900 dark:bg-rose-900/50 dark:text-rose-200",
  "Casual leave": "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200",
  "Unpaid leave": "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200",
};
const tone = (t: string) => TYPE_TONE[t] ?? "bg-violet-100 text-violet-900 dark:bg-violet-900/50 dark:text-violet-200";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A month of approved leave for the team (HR: everyone), colour-coded by type, with holidays. */
export default async function TeamCalendar({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { day } = hrNow();
  const m = /^\d{4}-\d{2}$/.test(str(sp, "m")) ? str(sp, "m") : day.slice(0, 7);
  const [y, mo] = m.split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1)), last = new Date(Date.UTC(y, mo, 0));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const shift = (n: number) => { const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return iso(d).slice(0, 7); };
  const all_ = isHr(user.role);
  const ids = [...myTeamIds(user.id), ...all<{ id: string }>(TEAM_SQL, user.id).map((r) => r.id)];
  const leave = all<{ id: string; owner_id: string; name: string; leave_type: string; start_date: string; end_date: string; half_day: number }>(
    `SELECT l.id, l.owner_id, u.name, l.leave_type, l.start_date, l.end_date, l.half_day FROM hr_leave l JOIN users u ON u.id = l.owner_id
      WHERE l.status = 'Approved' AND l.deactivated_at IS NULL AND l.start_date <= ? AND l.end_date >= ?
        ${all_ ? "" : `AND l.owner_id IN (${ids.map(() => "?").join(",")})`} ORDER BY u.name`, iso(last), iso(first), ...(all_ ? [] : ids));
  const holidays = new Map(all<{ date: string; name: string }>("SELECT date, name FROM hr_holidays WHERE date BETWEEN ? AND ? AND deactivated_at IS NULL", iso(first), iso(last)).map((h) => [h.date, h.name]));
  // Weeks start on Monday.
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [...Array(lead).fill(null)];
  for (let d = 1; d <= last.getUTCDate(); d++) cells.push(iso(new Date(Date.UTC(y, mo - 1, d))));
  while (cells.length % 7) cells.push(null);
  const types = [...new Set(leave.map((l) => l.leave_type))];
  return (
    <div className="space-y-4">
      <PageHeader title="Team calendar" subtitle={all_ ? "Approved leave for everyone." : "Approved leave for you, your team and your manager."} crumbs={[{ href: "/hrm", label: "Home" }]}
        actions={<div className="flex items-center gap-2"><LinkButton href={`/team-calendar?m=${shift(-1)}`}>‹ Previous</LinkButton>
          <span className="min-w-36 text-center font-semibold">{MONTHS[mo - 1]} {y}</span><LinkButton href={`/team-calendar?m=${shift(1)}`}>Next ›</LinkButton></div>} />
      <div className="flex flex-wrap gap-2 text-xs">
        {types.map((t) => <span key={t} className={cx("rounded px-2 py-0.5 font-medium", tone(t))}>{t}</span>)}
        <span className="rounded border border-line px-2 py-0.5 text-ink-2">Holiday</span>
      </div>
      <Card pad={false}>
        <div className="overflow-x-auto">
          <div className="grid min-w-[760px] grid-cols-7 text-sm">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="border-b border-line px-2 py-1.5 text-xs font-medium text-ink-2">{d}</div>)}
            {cells.map((c, i) => {
              const weekend = i % 7 >= 5;
              const on = c ? leave.filter((l) => l.start_date <= c && l.end_date >= c) : [];
              return (
                <div key={i} className={cx("min-h-24 border-b border-r border-line p-1.5", (!c || weekend) && "bg-surface-2/60", c === day && "ring-2 ring-inset ring-accent")}>
                  {c && <p className="text-xs font-medium text-ink-2">{Number(c.slice(8))}</p>}
                  {c && holidays.has(c) && <p className="mt-0.5 truncate rounded border border-line px-1 text-[11px] text-ink-2">{holidays.get(c)}</p>}
                  {!weekend && on.map((l) => (
                    <Link key={l.id} href={`/leave-requests/${l.id}`} title={`${l.name}: ${l.leave_type}`} className={cx("mt-0.5 block truncate rounded px-1 text-[11px] font-medium", tone(l.leave_type))}>
                      {l.name}{l.half_day ? " (½)" : ""}
                    </Link>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    </div>
  );
}
