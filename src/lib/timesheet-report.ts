import "server-only";
import { all } from "./db";
import type { SessionUser } from "./auth/session";
import { hrNow, isHr } from "./hrm";
import { TEAM_SQL } from "./records";
import type { SP } from "./page-helpers";
import { str } from "./page-helpers";

/**
 * Timesheet report: who sees which lines.
 *  - Super Admin / HR: everyone's.
 *  - Everyone else: their own, their team's (people who report to them, at any level),
 *    and every line on a project they own (whoever logged it).
 */
export type TsFilter = { from: string; to: string; project?: string; employee?: string; approvedOnly?: boolean };
export type TsLine = {
  date: string; owner_id: string; employee: string; project_id: string | null; project: string; project_owner: string | null;
  task: string | null; hours: number; receiving: number | null; outgoing: number | null; status: string; timesheet_id: string;
};

const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Monday of the week the day falls in. */
export const weekStart = (d: string) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));

/** The filter from the page's search params; defaults to this week (Monday to Sunday). */
export function tsFilter(sp: SP): TsFilter {
  const mon = weekStart(hrNow().day);
  let from = isDay(str(sp, "from")) ? str(sp, "from") : mon;
  let to = isDay(str(sp, "to")) ? str(sp, "to") : addDays(from, 6);
  if (to < from) [from, to] = [to, from];
  // At most a year at a time.
  if (Date.parse(to) - Date.parse(from) > 366 * 86_400_000) to = addDays(from, 366);
  return { from, to, project: str(sp, "project") || undefined, employee: str(sp, "employee") || undefined, approvedOnly: str(sp, "status") === "approved" };
}

export function tsDays(f: TsFilter) {
  const out: string[] = [];
  for (let d = f.from; d <= f.to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

function scope(user: SessionUser): { sql: string; params: string[] } {
  if (isHr(user.role)) return { sql: "1=1", params: [] };
  return { sql: `(t.owner_id = ? OR t.owner_id IN (${TEAM_SQL}) OR p.project_owner_id = ?)`, params: [user.id, user.id, user.id] };
}

export function tsLines(user: SessionUser, f: TsFilter, limit = 50_000): TsLine[] {
  const s = scope(user);
  const where = [s.sql, "t.date >= ?", "t.date <= ?", f.approvedOnly ? "t.status = 'Approved'" : "t.status <> 'Rejected'"];
  const p: (string | number)[] = [...s.params, f.from, f.to];
  if (f.project) { where.push("r.project_id = ?"); p.push(f.project); }
  if (f.employee) { where.push("t.owner_id = ?"); p.push(f.employee); }
  return all<TsLine>(
    `SELECT t.date, t.owner_id, u.name employee, r.project_id, COALESCE(p.name, r.project) project, po.name project_owner,
            r.task, r.hours, r.receiving, r.outgoing, t.status, t.id timesheet_id
       FROM hr_timesheet_rows r JOIN hr_timesheets t ON t.id = r.timesheet_id JOIN users u ON u.id = t.owner_id
       LEFT JOIN hr_projects p ON p.id = r.project_id LEFT JOIN users po ON po.id = p.project_owner_id
      WHERE ${where.join(" AND ")} ORDER BY t.date, u.name, r.id LIMIT ?`, ...p, limit);
}

/** People and projects to offer in the filters (only ones the user can report on). */
export function tsChoices(user: SessionUser) {
  const hr = isHr(user.role);
  const people = hr
    ? all<{ id: string; name: string }>("SELECT id, name FROM users WHERE is_system = 0 ORDER BY name")
    : all<{ id: string; name: string }>(
      `SELECT id, name FROM users WHERE is_system = 0 AND (id = ? OR id IN (${TEAM_SQL})
         OR id IN (SELECT t.owner_id FROM hr_timesheets t JOIN hr_timesheet_rows r ON r.timesheet_id = t.id JOIN hr_projects p ON p.id = r.project_id WHERE p.project_owner_id = ?))
       ORDER BY name`, user.id, user.id, user.id);
  const projects = all<{ id: string; name: string; status: string; mine: number }>(
    "SELECT id, name, status, project_owner_id = ? AS mine FROM hr_projects WHERE deactivated_at IS NULL ORDER BY status = 'Closed', name", user.id);
  return { people, projects };
}

export type PersonSum = { id: string; name: string; byDay: Record<string, number>; hours: number; receiving: number; outgoing: number };
export type ProjectSum = { id: string; name: string; owner: string | null; hours: number; receiving: number; outgoing: number; people: number };

export function tsSummary(lines: TsLine[]) {
  const people = new Map<string, PersonSum>();
  const projects = new Map<string, ProjectSum & { who: Set<string> }>();
  const round = (n: number) => Math.round(n * 100) / 100;
  for (const l of lines) {
    const p = people.get(l.owner_id) ?? { id: l.owner_id, name: l.employee, byDay: {}, hours: 0, receiving: 0, outgoing: 0 };
    p.byDay[l.date] = round((p.byDay[l.date] ?? 0) + l.hours);
    p.hours = round(p.hours + l.hours); p.receiving += l.receiving ?? 0; p.outgoing += l.outgoing ?? 0;
    people.set(l.owner_id, p);
    const key = l.project_id ?? `name:${l.project}`;
    const j = projects.get(key) ?? { id: key, name: l.project, owner: l.project_owner, hours: 0, receiving: 0, outgoing: 0, people: 0, who: new Set<string>() };
    j.hours = round(j.hours + l.hours); j.receiving += l.receiving ?? 0; j.outgoing += l.outgoing ?? 0; j.who.add(l.owner_id); j.people = j.who.size;
    projects.set(key, j);
  }
  const total = { hours: round(lines.reduce((s, l) => s + l.hours, 0)), receiving: lines.reduce((s, l) => s + (l.receiving ?? 0), 0), outgoing: lines.reduce((s, l) => s + (l.outgoing ?? 0), 0) };
  return {
    people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
    projects: [...projects.values()].map((p) => ({ id: p.id, name: p.name, owner: p.owner, hours: p.hours, receiving: p.receiving, outgoing: p.outgoing, people: p.people })).sort((a, b) => b.hours - a.hours),
    total,
  };
}
