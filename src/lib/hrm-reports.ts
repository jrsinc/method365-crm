import "server-only";
import { all } from "./db";
import type { SessionUser } from "./auth/session";
import { scopeSql } from "./records";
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
    `SELECT a.id, a.date, a.owner_id, u.name employee, l.name location, a.check_in, a.check_out, a.hours, a.break_minutes, a.net_hours,
            a.away_count, a.tracking_lost, a.daily_update, a.status,
            (SELECT ph.id FROM hr_photos ph WHERE ph.attendance_id = a.id AND ph.kind = 'in' ORDER BY ph.created_at LIMIT 1) photo_in,
            (SELECT ph.id FROM hr_photos ph WHERE ph.attendance_id = a.id AND ph.kind = 'out' ORDER BY ph.created_at DESC LIMIT 1) photo_out
       FROM hr_attendance a LEFT JOIN users u ON u.id = a.owner_id LEFT JOIN hr_locations l ON l.id = a.location_id
      WHERE ${where.join(" AND ")} ORDER BY a.date DESC, u.name LIMIT ?`, ...p, limit);
}
