import Link from "@/components/link";
import type { SessionUser } from "@/lib/auth/session";
import { all } from "@/lib/db";
import { attendanceRows } from "@/lib/hrm-reports";
import { hrNow } from "@/lib/hrm";
import { hrAdmin, TEAM_SQL } from "@/lib/records";
import { str, type SP } from "@/lib/page-helpers";
import { Badge, Button, Card, Input, Label, LinkButton, PageHeader, Select } from "../ui";

const minus = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

/** Attendance: filter by dates, employee and location; time in/out, breaks, net hours, alerts, snapshots, daily update. */
export function AttendanceReport({ user, sp, canAdd }: { user: SessionUser; sp: SP; canAdd: boolean }) {
  const { day } = hrNow();
  const f = { from: str(sp, "from") || minus(day, 6), to: str(sp, "to") || day, owner: str(sp, "owner") || undefined, location: str(sp, "location") || undefined };
  const rows = attendanceRows(user, f);
  const admin = hrAdmin(user);
  const people = admin
    ? all<{ id: string; name: string }>("SELECT id, name FROM users WHERE active = 1 AND is_system = 0 ORDER BY name")
    : all<{ id: string; name: string }>(`SELECT id, name FROM users WHERE id = ? OR id IN (${TEAM_SQL}) ORDER BY name`, user.id, user.id);
  const locations = all<{ id: string; name: string }>("SELECT id, name FROM hr_locations WHERE deactivated_at IS NULL ORDER BY name");
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const total = rows.reduce((s, r) => s + (r.net_hours ?? 0), 0);
  return (
    <div className="space-y-4">
      <PageHeader title="Attendance" subtitle={`${rows.length} entr${rows.length === 1 ? "y" : "ies"} · ${Math.round(total * 10) / 10} net hours`}
        crumbs={[{ href: "/hrm", label: "Home" }]}
        actions={<div className="flex gap-2"><LinkButton href={`/api/hrm/attendance-csv?${qs}`} prefetch={false}>Export CSV</LinkButton>{canAdd && <LinkButton href="/attendance/new">Add entry by hand</LinkButton>}</div>} />
      <Card>
        <form className="grid grid-cols-2 gap-3 md:grid-cols-5 md:items-end">
          <div><Label htmlFor="from">From</Label><Input id="from" name="from" type="date" defaultValue={f.from} /></div>
          <div><Label htmlFor="to">To</Label><Input id="to" name="to" type="date" defaultValue={f.to} /></div>
          <div><Label htmlFor="owner">Employee</Label>
            <Select id="owner" name="owner" defaultValue={f.owner ?? ""}><option value="">Everyone you can see</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
          <div><Label htmlFor="location">Location</Label>
            <Select id="location" name="location" defaultValue={f.location ?? ""}><option value="">All locations</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></div>
          <div className="col-span-2 flex gap-2 md:col-span-1"><Button variant="primary" type="submit">Show</Button><LinkButton href="/attendance">Reset</LinkButton></div>
        </form>
      </Card>
      <Card pad={false}>
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="sticky top-0 z-10 bg-surface"><tr className="border-b border-line text-left text-xs text-ink-2">
              {["Date", "Employee", "Location", "In", "Out", "Break", "Net hours", "Away alerts", "Face snapshots", "Daily update"].map((h) => (
                <th key={h} className={`px-3 py-2 font-medium ${["Break", "Net hours", "Away alerts"].includes(h) ? "text-right" : ""}`}>{h}</th>))}
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line align-top last:border-0 hover:bg-surface-2">
                  <td className="whitespace-nowrap px-3 py-2"><Link href={`/attendance/${r.id}`} className="font-medium text-accent hover:underline">{r.date}</Link></td>
                  <td className="px-3 py-2">{r.employee ?? "—"}</td>
                  <td className="px-3 py-2 text-ink-2">{r.location ?? "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{r.check_in ?? "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{r.check_out ?? (r.check_in ? <Badge tone="green">In</Badge> : "—")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.break_minutes != null ? `${Math.round(r.break_minutes)} min` : "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.net_hours ?? "—"}</td>
                  <td className="px-3 py-2 text-right">
                    {r.away_count || r.tracking_lost ? (
                      <Link href={`/attendance/${r.id}#log`} className="inline-flex gap-1">
                        {r.away_count ? <Badge tone="red">{r.away_count} away</Badge> : null}{r.tracking_lost ? <Badge tone="amber">lost</Badge> : null}
                      </Link>
                    ) : <span className="text-ink-3">0</span>}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex gap-1">
                      {[r.photo_in, r.photo_out].filter(Boolean).map((pid) => (
                        <a key={pid} href={`/api/hrm/photo/${pid}`} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/api/hrm/photo/${pid}`} alt="Face snapshot" loading="lazy" className="h-10 w-10 rounded object-cover" />
                        </a>
                      ))}
                      {!r.photo_in && !r.photo_out && <span className="text-ink-3">—</span>}
                    </div>
                  </td>
                  <td className="max-w-[280px] px-3 py-2 text-xs text-ink-2"><span className="line-clamp-3 whitespace-pre-line">{r.daily_update ?? "—"}</span></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={10} className="px-3 py-8 text-center text-ink-2">No attendance in these dates.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
