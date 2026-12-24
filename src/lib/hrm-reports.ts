import "server-only";
import { all } from "./db";
import type { SessionUser } from "./auth/session";
import { scopeSql, TEAM_SQL } from "./records";
import { RESOURCES } from "./resources";

export type AttendanceFilter = { from: string; to: string; owner?: string; location?: string };
export type AttendanceRow = {
  id: string; date: string; owner_id: string | null; employee: string | null; location: string | null; check_in: string | null; check_out: string | null;
  hours: number | null; break_minutes: number | null; net_hours: number | null; away_count: number; tracking_lost: number; daily_update: string | null;
  status: string; photo_in: string | null; photo_out: string | null;
};

const isDate = (s: string | undefined) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Attendance the user may see (own, team's, or everyone's for HR), filtered by dates, employee and location. */
export function attendanceRows(user: SessionUser, f: AttendanceFilter, limit = 2000): AttendanceRow[] {
  const s = scopeSql(RESOURCES.attendance, user, "a");
  const where = [s.sql, "a.deactivated_at IS NULL"];
  const p: (string | number)[] = [...(s.params as string[])];
  if (isDate(f.from)) { where.push("a.date >= ?"); p.push(f.from); }
  if (isDate(f.to)) { where.push("a.date <= ?"); p.push(f.to); }
  if (f.owner) { where.push("a.owner_id = ?"); p.push(f.owner); }
  if (f.location) { where.push("a.location_id = ?"); p.push(f.location); }
  return all<AttendanceRow>(
    `SELECT a.id, a.date, a.owner_id, u.name employee, COALESCE(l.name, CASE WHEN a.wfh_leave_id IS NOT NULL THEN 'Home' WHEN a.anywhere = 1 THEN 'Other location' END) location, a.check_in, a.check_out, a.hours, a.break_minutes, a.net_hours,
            a.away_count, a.tracking_lost, a.daily_update, a.status,
            (SELECT ph.id FROM hr_photos ph WHERE ph.attendance_id = a.id AND ph.kind = 'in' ORDER BY ph.created_at LIMIT 1) photo_in,
            (SELECT ph.id FROM hr_photos ph WHERE ph.attendance_id = a.id AND ph.kind = 'out' ORDER BY ph.created_at DESC LIMIT 1) photo_out
       FROM hr_attendance a LEFT JOIN users u ON u.id = a.owner_id LEFT JOIN hr_locations l ON l.id = a.location_id
      WHERE ${where.join(" AND ")} ORDER BY a.date DESC, u.name LIMIT ?`, ...p, limit);
}

/** Who hasn't submitted a timesheet for a day: the manager's team (everyone for HR), leaving out people on approved leave. */
export function missingTimesheets(user: SessionUser, day: string, hr: boolean): { id: string; name: string }[] {
  const scope = hr ? "1=1" : `u.id IN (${TEAM_SQL})`;
  return all<{ id: string; name: string }>(
    `SELECT u.id, u.name FROM users u WHERE u.active = 1 AND u.is_system = 0 AND ${scope} AND u.id <> ?
       AND NOT EXISTS (SELECT 1 FROM hr_timesheets t WHERE t.owner_id = u.id AND t.date = ?)
       AND NOT EXISTS (SELECT 1 FROM hr_leave l WHERE l.owner_id = u.id AND l.status = 'Approved' AND l.leave_type <> 'Work from home' AND ? BETWEEN l.start_date AND l.end_date AND l.deactivated_at IS NULL)
     ORDER BY u.name`, ...(hr ? [] : [user.id]), user.id, day, day);
}

export type ExpenseListRow = {
  id: string; number: string | null; owner_id: string; employee: string; date: string; category: string; amount: number; currency: string;
  merchant: string | null; description: string; no_receipt: number; receipt_file_id: string | null; status: string; created_at: string;
};

/** Expense claims the user may see: their own, their team's (Organogram), or everyone's for HR. */
export function expenseRows(user: SessionUser, hr: boolean, f: { owner?: string; status?: string }, limit = 1000): ExpenseListRow[] {
  const where = [hr ? "1=1" : `(e.owner_id = ? OR e.owner_id IN (${TEAM_SQL}))`];
  const p: (string | number)[] = hr ? [] : [user.id, user.id];
  if (f.owner) { where.push("e.owner_id = ?"); p.push(f.owner); }
  if (f.status) { where.push("e.status = ?"); p.push(f.status); }
  return all<ExpenseListRow>(
    `SELECT e.id, e.number, e.owner_id, u.name employee, e.date, e.category, e.amount, e.currency, e.merchant, e.description, e.no_receipt,
            e.receipt_file_id, e.status, e.created_at
       FROM hr_expenses e JOIN users u ON u.id = e.owner_id WHERE ${where.join(" AND ")} ORDER BY e.created_at DESC LIMIT ?`, ...p, limit);
}
