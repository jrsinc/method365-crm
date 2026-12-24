import Link from "@/components/link";
import { WFH_NEW_HREF } from "@/lib/leave-form";
import { requireUser } from "@/lib/auth/dal";
import { all, get } from "@/lib/db";
import { hrAdmin, TEAM_SQL } from "@/lib/records";
import { moduleLevel } from "@/lib/roles";
import { unreadPlaybooks } from "@/lib/playbooks";
import { AVAILABILITY, availability, canCheckInAnywhere, faceEnrolled, hasReports, hrNow, myLeave, myTeamIds, openAttendance, openBreak, wfhOn } from "@/lib/hrm";
import { HRM } from "@/lib/hrm-config";
import { appliesSql, userCountry } from "@/lib/holidays";
import { missingTimesheets } from "@/lib/hrm-reports";
import { LEAVE_STATUSES } from "@/lib/config";
import { date, dateTime } from "@/lib/format";
import { QuickStatus } from "@/components/quick-status";
import { PunchCard, type PunchState } from "@/components/hrm/punch-card";
import { BrowserAlertsButton } from "@/components/hrm/tracker";
import { Avatar, Card, KpiCard, LinkButton, Notice, cx } from "@/components/ui";
import { days as leaveDays } from "@/lib/leave-policy";

export const metadata = { title: "HRM dashboard" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-3 flex items-start gap-2">
      <span className="mt-0.5 h-4 w-1 rounded bg-accent" />
      <div>
        <h2 className="font-semibold">{title}</h2>
        {sub && <p className="text-xs text-ink-3">{sub}</p>}
      </div>
    </div>
  );
}

export default async function HrmHome() {
  const user = await requireUser();
  const { day } = hrNow();
  const admin = hrAdmin(user);
  const manager = admin || hasReports(user.id);
  const can = (k: string) => moduleLevel(user.role, k) !== "none";

  // ---- my day ----
  const open = openAttendance(user.id);
  const today = open ?? get<{ id: string; check_in: string | null; check_out: string | null; check_in_at: string | null; net_hours: number | null; break_minutes: number | null; location_id: string | null }>(
    "SELECT id, check_in, check_out, check_in_at, net_hours, break_minutes, location_id FROM hr_attendance WHERE owner_id = ? AND date = ? AND deactivated_at IS NULL", user.id, day);
  const brk = open ? openBreak(open.id) : undefined;
  const t = today as (typeof today & { check_out?: string | null; net_hours?: number | null }) | undefined;
  const punch: PunchState = {
    status: open ? "in" : t?.check_out ? "done" : "not_in",
    checkIn: t?.check_in ?? null, checkOut: t?.check_out ?? null, checkInAt: t?.check_in_at ?? null,
    breakMinutes: Math.round(Number(t?.break_minutes ?? 0)), netHours: t?.net_hours ?? null,
    location: t?.location_id ? get<{ name: string }>("SELECT name FROM hr_locations WHERE id = ?", t.location_id)?.name ?? null
      : t && get("SELECT 1 FROM hr_attendance WHERE id = ? AND wfh_leave_id IS NOT NULL", t.id) ? "Home"
      : t && get("SELECT 1 FROM hr_attendance WHERE id = ? AND anywhere = 1", t.id) ? "Other location" : null,
    wfhToday: !!wfhOn(user.id, day), anywhere: canCheckInAnywhere(user.id),
    openBreak: brk ? { kind: brk.kind as "lunch" | "short", startedAt: brk.started_at } : null,
    lunchTaken: !!(t && get("SELECT 1 FROM hr_breaks WHERE attendance_id = ? AND kind = 'lunch'", t.id)),
    faceRequired: HRM.faceRequired, enrolled: faceEnrolled(user.id),
    canLog: !["none", "view"].includes(moduleLevel(user.role, "attendance")),
    lunchMax: HRM.lunchMaxMin, shortMax: HRM.shortMaxMin,
  };
  const leave = myLeave(user.id, day);
  const paid = leave.balances[0];
  const personal = get<{ local_address: string | null; permanent_address: string | null; contacts: string | null }>(
    "SELECT local_address, permanent_address, contacts FROM hr_personal WHERE user_id = ?", user.id);
  const personalDone = !!(personal?.local_address && personal.permanent_address && personal.contacts && personal.contacts !== "[]");
  const myPending = get<{ n: number }>("SELECT COUNT(*) n FROM hr_leave WHERE owner_id = ? AND status = 'Pending' AND deactivated_at IS NULL", user.id)!.n;

  // ---- availability (my team preview; managers: their people; HR: everyone) ----
  const everyone = availability(day);
  const teamIds = myTeamIds(user.id);
  const reports = manager && !admin ? new Set(all<{ id: string }>(TEAM_SQL, user.id).map((r) => r.id)) : null;
  const managed = admin ? everyone : everyone.filter((p) => reports?.has(p.id));
  const count = (k: string) => managed.filter((p) => p.status === k).length;

  // ---- manager work ----
  const pending = manager && can("leave-requests") ? all<{ id: string; name: string | null; leave_type: string; start_date: string; end_date: string; days: number | null; status: string }>(
    `SELECT l.id, u.name, l.leave_type, l.start_date, l.end_date, l.days, l.status FROM hr_leave l LEFT JOIN users u ON u.id = l.owner_id
      WHERE l.status = 'Pending' AND l.deactivated_at IS NULL AND l.owner_id <> ?${admin ? "" : ` AND l.owner_id IN (${TEAM_SQL})`}
      ORDER BY l.start_date LIMIT 20`, ...(admin ? [user.id] : [user.id, user.id])) : [];
  const locations = get<{ n: number }>("SELECT COUNT(*) n FROM hr_locations WHERE deactivated_at IS NULL")!.n;
  const teamFilter = admin ? "" : ` AND owner_id IN (${TEAM_SQL})`;
  const teamParams = admin ? [user.id] : [user.id, user.id];
  const tsReview = manager ? get<{ n: number }>(`SELECT COUNT(*) n FROM hr_timesheets WHERE status = 'Submitted' AND owner_id <> ?${teamFilter}`, ...teamParams)!.n : 0;
  const tsMissing = manager ? missingTimesheets(user, day, admin).length : 0;
  const expReview = manager ? get<{ n: number }>(`SELECT COUNT(*) n FROM hr_expenses WHERE status = 'Submitted' AND owner_id <> ?${teamFilter}`, ...teamParams)!.n : 0;
  const assetReqs = manager && can("assets") ? get<{ n: number }>(`SELECT COUNT(*) n FROM hr_asset_requests WHERE status = 'Pending' AND owner_id <> ?${teamFilter}`, ...teamParams)!.n : 0;
  const assetReqsLate = manager && can("assets") ? get<{ n: number }>(`SELECT COUNT(*) n FROM hr_asset_requests WHERE status = 'Pending' AND escalated_at IS NOT NULL AND owner_id <> ?${teamFilter}`, ...teamParams)!.n : 0;
  const assetTickets = manager && can("assets") ? get<{ n: number }>(`SELECT COUNT(*) n FROM hr_asset_tickets WHERE status IN ('Open', 'In progress') AND owner_id <> ?${teamFilter}`, ...teamParams)!.n : 0;
  const toRead = can("training") ? unreadPlaybooks(user.id).length : 0;
  const toReceive = can("assets") ? get<{ n: number }>("SELECT COUNT(*) n FROM hr_asset_assignments g JOIN hr_assets a ON a.id = g.asset_id WHERE g.user_id = ? AND g.returned_at IS NULL AND g.status <> 'Received' AND a.holder_id = g.user_id", user.id)!.n : 0;
  const myTimesheet = get<{ id: string; status: string; total_hours: number }>("SELECT id, status, total_hours FROM hr_timesheets WHERE owner_id = ? AND date = ?", user.id, day);
  const alerts = manager ? all<{ id: number; title: string; href: string | null; created_at: string }>(
    `SELECT id, title, href, created_at FROM notifications WHERE user_id = ? AND (href LIKE '/attendance%' OR href LIKE '/leave-requests%' OR href LIKE '/asset%' OR href = '/hrm')
      ORDER BY id DESC LIMIT 8`, user.id) : [];
  // Upcoming holidays for this person's country (their work location).
  const holidays = all<{ id: string; name: string; date: string }>(`SELECT id, name, date FROM hr_holidays WHERE date >= ? AND deactivated_at IS NULL AND ${appliesSql()} ORDER BY date LIMIT 5`, day, userCountry(user.id) ?? "");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-ink-3"><Link href="/hrm" className="hover:text-accent">Home</Link> › Dashboard</p>
          <h1 className="text-xl font-semibold tracking-tight">Hello, {user.name.split(/\s+/)[0]}</h1>
          <p className="text-sm text-ink-2">{date(day)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <BrowserAlertsButton />
          {can("leave-requests") && <LinkButton href={WFH_NEW_HREF}>Apply for work from home</LinkButton>}
          {can("leave-requests") && <LinkButton href="/leave-requests/new" variant="primary">Apply for leave</LinkButton>}
        </div>
      </div>

      {/* reminders */}
      {(HRM.faceRequired && !punch.enrolled) || !personalDone || toReceive > 0 || toRead > 0 ? (
        <div className="space-y-2">
          {HRM.faceRequired && !punch.enrolled && <Notice tone="amber">Enrol your Face ID before your first check-in. <Link href="/face-id" className="font-medium underline">Enrol now</Link></Notice>}
          {toReceive > 0 && <Notice tone="amber">{toReceive === 1 ? "An asset assigned to you is" : `${toReceive} assets assigned to you are`} waiting for you to confirm receipt. <Link href="/assets" className="font-medium underline">Confirm now</Link></Notice>}
          {toRead > 0 && <Notice tone="amber">{toRead === 1 ? "A company playbook is" : `${toRead} company playbooks are`} waiting for you to read. <Link href="/training" className="font-medium underline">Read now</Link></Notice>}
          {!personalDone && <Notice tone="amber">Your personal and emergency details aren&apos;t complete. <Link href="/my-details" className="font-medium underline">Add them</Link></Notice>}
        </div>
      ) : null}

      {manager && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <KpiCard href="/availability" label={admin ? "Employees" : "Your team"} value={managed.length} icon="users" />
          <KpiCard href="/availability?status=available" label="Checked in now" value={count("available") + count("break") + count("away") + count("unknown")} icon="clock" tone="green" />
          <KpiCard href="/availability?status=break" label="On break" value={count("break")} icon="clock" tone="blue" />
          <KpiCard href="/availability?status=away" label="Away from location" value={count("away") + count("unknown")} hint={count("unknown") ? `${count("unknown")} location unknown` : undefined} icon="alert" tone={count("away") + count("unknown") ? "red" : "green"} />
          <KpiCard href="/availability?status=leave" label="On leave today" value={count("leave")} icon="calendar" tone="violet" />
          <KpiCard href="/leave-requests?status=Pending" label="Leave requests" value={pending.length} hint="waiting for you" icon="stamp" tone={pending.length ? "amber" : "green"} />
          <KpiCard href="/timesheets" label="Timesheets to review" value={tsReview} icon="report" tone={tsReview ? "amber" : "green"} />
          <KpiCard href="/timesheets" label="Missing timesheets" value={tsMissing} hint="not submitted today" icon="alert" tone={tsMissing ? "red" : "green"} />
          <KpiCard href="/work-locations" label="Locations" value={locations} icon="pin" tone="violet" />
          <KpiCard href="/expenses?status=Submitted" label="Expenses to approve" value={expReview} icon="dollar" tone={expReview ? "amber" : "green"} />
          {can("assets") && <KpiCard href="/asset-requests?status=Pending" label="Asset requests" value={assetReqs} hint={assetReqsLate ? `${assetReqsLate} escalated` : "waiting for a decision"} icon="box" tone={assetReqsLate ? "red" : assetReqs ? "amber" : "green"} />}
          {can("assets") && <KpiCard href="/asset-tickets" label="Open asset tickets" value={assetTickets} icon="alert" tone={assetTickets ? "red" : "green"} />}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card>
          <SectionTitle title="My day" sub="check in, breaks and check out" />
          <PunchCard s={punch} />
        </Card>

        <Card>
          <SectionTitle title="Today" sub={date(day)} />
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-md bg-surface-2 p-3"><dt className="text-xs text-ink-3">Worked (net)</dt><dd className="text-lg font-semibold tabular-nums">{punch.status === "done" ? `${punch.netHours ?? 0} h` : punch.status === "in" ? "In progress" : "—"}</dd></div>
            <div className="rounded-md bg-surface-2 p-3"><dt className="text-xs text-ink-3">Breaks</dt><dd className="text-lg font-semibold tabular-nums">{punch.breakMinutes} min</dd></div>
            <div className="col-span-2 rounded-md bg-surface-2 p-3">
              <dt className="text-xs text-ink-3">Today&apos;s timesheet</dt>
              <dd className="flex items-baseline justify-between">
                <span className="font-semibold">{myTimesheet ? `${myTimesheet.status} · ${myTimesheet.total_hours} h` : "Not submitted"}</span>
                <Link href={myTimesheet ? `/timesheets/${myTimesheet.id}` : `/timesheets/edit?date=${day}`} className="text-xs text-accent hover:underline">{myTimesheet ? "Open" : "Fill in"}</Link>
              </dd>
            </div>
            <div className="col-span-2 rounded-md bg-surface-2 p-3">
              <dt className="text-xs text-ink-3">Paid leave left in {leave.year}</dt>
              <dd className="flex items-baseline justify-between">
                <span className="text-lg font-semibold tabular-nums">{leaveDays(Math.max(0, paid.allowance - paid.used))} days{paid.monthly ? <span className="ml-1 text-xs font-normal text-ink-3">({leaveDays(paid.allowance)} of {leaveDays(paid.yearly)} built up)</span> : <span className="ml-1 text-xs font-normal text-ink-3">of {leaveDays(paid.yearly)}</span>}</span>
                {myPending > 0 && <Link href={`/leave-requests?owner_id=${user.id}&status=Pending`} className="text-xs text-accent hover:underline">{myPending} waiting</Link>}
              </dd>
            </div>
          </dl>
          {holidays.length > 0 && (
            <div className="mt-4">
              <p className="mb-1 text-xs font-medium text-ink-3">Upcoming holidays</p>
              <ul className="space-y-1 text-sm">{holidays.map((h) => <li key={h.id} className="flex justify-between"><span>{h.name}</span><span className="text-ink-2">{short(h.date)}</span></li>)}</ul>
            </div>
          )}
        </Card>

        <Card>
          <SectionTitle title="My team now" sub="who's available" />
          <ul className="space-y-2">
            {everyone.filter((p) => teamIds.has(p.id) && p.id !== user.id).slice(0, 8).map((p) => {
              const a = AVAILABILITY.find((x) => x.key === p.status)!;
              return (
                <li key={p.id} className="flex items-center gap-2 text-sm">
                  <Avatar name={p.name} color={p.color} size={26} />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className={cx("shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium", a.tone)}>{a.label}</span>
                </li>
              );
            })}
            {everyone.filter((p) => teamIds.has(p.id) && p.id !== user.id).length === 0 && <li className="text-sm text-ink-2">No team set in the Organogram yet.</li>}
          </ul>
          <Link href="/availability" className="mt-3 inline-block text-sm text-accent hover:underline">See everyone →</Link>
        </Card>
      </div>

      {manager && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2" pad={false}>
            <div className="px-4 pt-4"><SectionTitle title="Leave waiting for your approval" sub={admin ? "everyone's, as HR" : "from people in your team"} /></div>
            {pending.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead><tr className="border-y border-line text-left text-xs text-ink-2">
                    <th className="px-4 py-2 font-medium">Employee</th><th className="px-4 py-2 font-medium">Leave</th>
                    <th className="px-4 py-2 font-medium">Dates</th><th className="px-4 py-2 text-right font-medium">Days</th><th className="px-4 py-2 font-medium">Decision</th>
                  </tr></thead>
                  <tbody>
                    {pending.map((p) => (
                      <tr key={p.id} className="border-b border-line last:border-0">
                        <td className="px-4 py-2"><Link href={`/leave-requests/${p.id}`} className="font-medium text-accent hover:underline">{p.name ?? "—"}</Link></td>
                        <td className="px-4 py-2">{p.leave_type}</td>
                        <td className="px-4 py-2 tabular-nums">{p.start_date === p.end_date ? short(p.start_date) : `${short(p.start_date)} – ${short(p.end_date)}`}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{p.days ?? "—"}</td>
                        <td className="px-4 py-2"><QuickStatus resource="leave-requests" id={p.id} field="status" value={p.status} options={LEAVE_STATUSES.filter((s) => s !== "Cancelled")} label="Leave status" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="px-4 pb-4 text-sm text-ink-2">Nothing waiting for you.</p>}
          </Card>
          <Card>
            <SectionTitle title="Recent alerts" sub={`${locations} work location${locations === 1 ? "" : "s"}`} />
            {alerts.length ? (
              <ul className="space-y-2 text-sm">
                {alerts.map((a) => (
                  <li key={a.id}>
                    <Link href={a.href ?? "/hrm"} className="hover:text-accent">{a.title}</Link>
                    <span className="block text-xs text-ink-3">{dateTime(a.created_at)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-2">No alerts yet.</p>}
          </Card>
        </div>
      )}
    </div>
  );
}
