import "server-only";
import { all, get } from "./db";
import { viewTimeZone } from "./format";
import { HRM } from "./hrm-config";
import { WFH } from "./config";
import { notify } from "./notify";
import { roleHas } from "./roles";
import { paidAllowance, sickAllowance } from "./leave-policy";
import type { SessionUser } from "./auth/session";

/* ---------- time ---------- */

/** Today's date (YYYY-MM-DD) and the time (HH:MM, 24-hour) on the viewer's computer clock. */
export function hrNow() {
  const tz = viewTimeZone();
  const d = new Date();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return { day, time };
}
export const localToday = () => hrNow().day;

/** Minutes since a database timestamp ("YYYY-MM-DD HH:MM:SS", UTC). */
export function minutesSince(ts: string | null | undefined, to = Date.now()) {
  if (!ts) return Infinity;
  return (to - Date.parse(`${ts.replace(" ", "T")}Z`)) / 60000;
}

/* ---------- people ---------- */

/** HR administration: Super Admins and roles with the "HR administration" permission. */
export const isHr = (role: string) => role === "SUPER_ADMIN" || roleHas(role, "hr.manage");

/** Who hears about an employee's alerts and requests: their manager (Organogram), or HR when they have none. */
export function alertRecipients(ownerId: string): string[] {
  const m = get<{ manager_id: string | null }>("SELECT manager_id FROM users WHERE id = ?", ownerId)?.manager_id;
  if (m && get("SELECT 1 FROM users WHERE id = ? AND active = 1", m)) return [m];
  return all<{ id: string; role: string }>("SELECT id, role FROM users WHERE active = 1 AND is_system = 0")
    .filter((u) => isHr(u.role)).map((u) => u.id);
}

/** Alerts the person's manager (or HR). `email: false` for routine events (check-in, check-out, back at the location). */
export function alertManagers(ownerId: string, title: string, href: string | null, heading: string, details?: string, email = true) {
  for (const id of alertRecipients(ownerId)) if (id !== ownerId) notify(id, title, href, { heading, details, email });
}

export const hasReports = (userId: string) => !!get("SELECT 1 FROM users WHERE manager_id = ? AND active = 1 LIMIT 1", userId);

/** Personal details: the employee, their own manager and HR. */
export function canSeePersonal(viewer: SessionUser, userId: string) {
  if (viewer.id === userId || isHr(viewer.role)) return true;
  return get<{ manager_id: string | null }>("SELECT manager_id FROM users WHERE id = ?", userId)?.manager_id === viewer.id;
}

/** "My team" for the directory and availability: my manager, people with the same manager, and people who report to me. */
export function myTeamIds(userId: string): Set<string> {
  const me = get<{ manager_id: string | null }>("SELECT manager_id FROM users WHERE id = ?", userId);
  const ids = all<{ id: string }>(
    `SELECT id FROM users WHERE active = 1 AND is_system = 0 AND (manager_id = ? OR (? IS NOT NULL AND (manager_id = ? OR id = ?)))`,
    userId, me?.manager_id ?? null, me?.manager_id ?? null, me?.manager_id ?? null).map((r) => r.id);
  return new Set([...ids, userId]);
}

/* ---------- leave balance ---------- */

export type LeaveBalance = { type: string; allowance: number; used: number; pending: number; yearly: number; perMonth?: number; monthly?: boolean };

/** This year's paid and sick leave: allowance, approved days and days waiting for approval. */
export function myLeave(userId: string, day: string) {
  const emp = get<{ id: string }>("SELECT id FROM hr_employees WHERE user_id = ? AND deactivated_at IS NULL", userId);
  const year = day.slice(0, 4);
  const sums = all<{ leave_type: string; status: string; d: number }>(
    `SELECT leave_type, status, COALESCE(SUM(days), 0) d FROM hr_leave
      WHERE owner_id = ? AND status IN ('Approved','Pending') AND substr(start_date, 1, 4) = ? AND deactivated_at IS NULL
      GROUP BY leave_type, status`, userId, year);
  const of = (type: string, status: string) => sums.find((s) => s.leave_type === type && s.status === status)?.d ?? 0;
  // Paid leave: what has built up so far this year under the company leave policy (or the person's own yearly number).
  const paid = paidAllowance(userId, day);
  const sick = sickAllowance(userId);
  const balances: LeaveBalance[] = [
    { type: "Paid leave", allowance: paid.earned, yearly: paid.yearly, perMonth: paid.perMonth, monthly: paid.monthly, used: of("Paid leave", "Approved"), pending: of("Paid leave", "Pending") },
    ...(emp ? [{ type: "Sick leave", allowance: sick, yearly: sick, used: of("Sick leave", "Approved"), pending: of("Sick leave", "Pending") }] : []),
  ];
  return { employeeId: emp?.id ?? null, balances, year };
}

/* ---------- locations ---------- */

/** Distance in metres between two points (haversine). */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export type WorkLocation = { id: string; name: string; latitude: number; longitude: number; radius_m: number };

/** GPS accuracy given the benefit of the doubt, capped so a very rough fix can't pass from far away. */
const slack = (accuracy: number) => Math.min(Math.max(0, accuracy || 0), 100);

/** A Super Admin let this person check in from anywhere, on any day. */
export const canCheckInAnywhere = (userId: string) =>
  !!get("SELECT 1 FROM hr_employees WHERE user_id = ? AND deactivated_at IS NULL AND checkin_anywhere = 1", userId);
/** Name shown for a check-in away from every work location by someone who may check in anywhere. */
export const OTHER_PLACE = "Other location";

/** Where this person may check in: their own location if HR set one, else every work location. */
export function allowedLocations(userId: string): WorkLocation[] {
  const own = get<{ location_id: string | null }>("SELECT location_id FROM hr_employees WHERE user_id = ? AND deactivated_at IS NULL", userId)?.location_id;
  return all<WorkLocation>(
    `SELECT id, name, latitude, longitude, radius_m FROM hr_locations
      WHERE deactivated_at IS NULL AND latitude IS NOT NULL AND longitude IS NOT NULL${own ? " AND id = ?" : ""} ORDER BY name`, ...(own ? [own] : []));
}

/** Approved work from home covering this day, with the home pin given in the request. */
export function wfhOn(userId: string, day: string) {
  return get<{ id: string; home_address: string | null; home_lat: number; home_lng: number }>(
    `SELECT id, home_address, home_lat, home_lng FROM hr_leave
      WHERE owner_id = ? AND leave_type = ? AND status = 'Approved' AND deactivated_at IS NULL AND ? BETWEEN start_date AND end_date
        AND home_lat IS NOT NULL AND home_lng IS NOT NULL ORDER BY start_date DESC LIMIT 1`, userId, WFH, day) ?? null;
}

/** A work-from-home day's home as a check-in place. Its id starts "home:" (it isn't a row in Work locations). */
export const HOME_PREFIX = "home:";
const homeLocation = (w: { id: string; home_lat: number; home_lng: number }): WorkLocation =>
  ({ id: HOME_PREFIX + w.id, name: "Home", latitude: w.home_lat, longitude: w.home_lng, radius_m: HRM.homeRadiusM });

/**
 * Is this position inside an allowed location (or at home on an approved work-from-home day)? Returns the nearest one either way.
 * `anywhere`: the person may be in any place; a work location or home they happen to be at is still named (location null: neither).
 */
export function checkPosition(userId: string, lat: number, lng: number, accuracy: number, anywhere = false, day = localToday()) {
  const wfh = wfhOn(userId, day);
  const locs = [...(wfh ? [homeLocation(wfh)] : []), ...allowedLocations(userId)];
  if (!locs.length && !anywhere) return { ok: false as const, error: "No work location is set up for you yet. Ask HR to add one under Work locations." };
  const ranked = locs.map((l) => ({ l, d: distanceM(lat, lng, l.latitude, l.longitude) })).sort((a, b) => a.d - b.d);
  const inside = ranked.find((x) => x.d - slack(accuracy) <= x.l.radius_m);
  if (inside) return { ok: true as const, location: inside.l, distance: Math.round(inside.d) };
  if (anywhere) return { ok: true as const, location: null, distance: null };
  const n = ranked[0];
  // A reading this rough is a guess (usually from the internet connection), not a real position: say so plainly.
  if (accuracy > 1000) return { ok: false as const, location: n.l, distance: Math.round(n.d),
    error: `Your device couldn't find where you are: its location is only accurate to about ${Math.round(accuracy / 1000).toLocaleString("en-US")} km. `
      + "On a Windows computer turn on Settings → Privacy & security → Location (and let apps and desktop apps use it) and switch Wi-Fi on, then try again. Or check in from your phone." };
  return { ok: false as const, location: n.l, distance: Math.round(n.d),
    error: `Your device puts you about ${Math.round(n.d).toLocaleString("en-US")} m from ${n.l.name}${accuracy ? ` (accurate to about ${Math.round(accuracy).toLocaleString("en-US")} m)` : ""}. You can check in within ${n.l.radius_m} m.`
      + " Computers without GPS often show the wrong place: try your phone, or ask HR to check the location's pin and radius." };
}

/** Away needs a clear step outside (radius + a margin), back needs a clear step inside, so GPS jitter doesn't flip it. */
export function awayState(wasAway: boolean, distance: number, radius: number, accuracy: number) {
  if (!wasAway) return distance > radius + Math.max(30, slack(accuracy));
  return distance > Math.max(radius - 10, radius * 0.9);
}

/* ---------- face ---------- */

export function validDescriptor(d: unknown): d is number[] {
  return Array.isArray(d) && d.length === 128 && d.every((x) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) < 10);
}

/** Smallest distance to any enrolled sample, or null when the person hasn't enrolled. */
export function faceDistance(userId: string, d: number[]): number | null {
  const row = get<{ descriptors: string }>("SELECT descriptors FROM hr_faces WHERE user_id = ?", userId);
  if (!row) return null;
  let samples: number[][] = [];
  try { samples = JSON.parse(row.descriptors); } catch { return null; }
  let best = Infinity;
  for (const s of samples) {
    if (!validDescriptor(s)) continue;
    let sum = 0;
    for (let i = 0; i < 128; i++) sum += (s[i] - d[i]) ** 2;
    best = Math.min(best, Math.sqrt(sum));
  }
  return Number.isFinite(best) ? best : null;
}

export const faceEnrolled = (userId: string) => !!get("SELECT 1 FROM hr_faces WHERE user_id = ?", userId);

/* ---------- attendance ---------- */

export type OpenAttendance = {
  id: string; date: string; check_in: string | null; check_in_at: string; location_id: string | null; away: number;
  last_ping_at: string | null; tracking_lost: number; break_minutes: number | null; wfh_leave_id: string | null; anywhere: number;
};

/** The entry this person is checked in on (checked in, not out; today or a night shift from yesterday). */
export function openAttendance(userId: string): OpenAttendance | null {
  return get<OpenAttendance>(
    `SELECT id, date, check_in, check_in_at, location_id, away, last_ping_at, tracking_lost, break_minutes, wfh_leave_id, anywhere FROM hr_attendance
      WHERE owner_id = ? AND check_in_at IS NOT NULL AND check_out_at IS NULL AND deactivated_at IS NULL
        AND check_in_at >= datetime('now', '-20 hours') ORDER BY check_in_at DESC LIMIT 1`, userId) ?? null;
}

export type OpenBreak = { id: string; kind: string; started_at: string };
export const openBreak = (attendanceId: string) =>
  get<OpenBreak>("SELECT id, kind, started_at FROM hr_breaks WHERE attendance_id = ? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1", attendanceId);

/* ---------- who's available ---------- */

export type Availability = "available" | "break" | "away" | "leave" | "out" | "not_in" | "unknown";
export const AVAILABILITY: { key: Availability; label: string; tone: string }[] = [
  { key: "available", label: "Available", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" },
  { key: "break", label: "On break", tone: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300" },
  { key: "away", label: "Away from location", tone: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300" },
  { key: "leave", label: "On leave", tone: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300" },
  { key: "out", label: "Checked out", tone: "bg-surface-2 text-ink-2" },
  { key: "not_in", label: "Not checked in", tone: "bg-surface-2 text-ink-3" },
  { key: "unknown", label: "Location unknown", tone: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
];

export type PersonStatus = {
  id: string; name: string; color: string; title: string | null; department: string | null; status: Availability;
  detail: string; location: string | null;
};

/** Everyone's status right now (active people, not the system account). */
export function availability(day: string): PersonStatus[] {
  const people = all<{ id: string; name: string; avatar_color: string; title: string | null; department: string | null }>(
    `SELECT u.id, u.name, u.avatar_color, u.job_title title, u.department department
       FROM users u
      WHERE u.active = 1 AND u.is_system = 0 ORDER BY u.name`);
  const leave = new Map(all<{ owner_id: string; leave_type: string; end_date: string }>(
    "SELECT owner_id, leave_type, end_date FROM hr_leave WHERE status = 'Approved' AND ? BETWEEN start_date AND end_date AND deactivated_at IS NULL", day)
    .map((l) => [l.owner_id, l]));
  // Working from home isn't leave: those people show as checked in (at Home) or not checked in yet.
  const home = new Set([...leave].filter(([, l]) => l.leave_type === WFH).map(([id]) => id));
  for (const id of home) leave.delete(id);
  const att = new Map(all<{ id: string; owner_id: string; check_in: string | null; check_out: string | null; check_out_at: string | null; away: number;
    tracking_lost: number; last_ping_at: string | null; check_in_at: string | null; loc: string | null }>(
    `SELECT a.id, a.owner_id, a.check_in, a.check_out, a.check_out_at, a.away, a.tracking_lost, a.last_ping_at, a.check_in_at,
            COALESCE(l.name, CASE WHEN a.wfh_leave_id IS NOT NULL THEN 'Home' WHEN a.anywhere = 1 THEN 'Other location' END) loc
       FROM hr_attendance a LEFT JOIN hr_locations l ON l.id = a.location_id
      WHERE a.deactivated_at IS NULL AND (a.date = ? OR (a.check_in_at IS NOT NULL AND a.check_out_at IS NULL AND a.check_in_at >= datetime('now','-20 hours')))
      ORDER BY a.date`, day).map((a) => [a.owner_id, a]));
  const breaks = new Map(all<{ owner_id: string; kind: string; started_at: string }>(
    "SELECT owner_id, kind, started_at FROM hr_breaks WHERE ended_at IS NULL AND started_at >= datetime('now','-20 hours')").map((b) => [b.owner_id, b]));
  return people.map((p) => {
    const base = { id: p.id, name: p.name, color: p.avatar_color, title: p.title, department: p.department, location: null as string | null };
    const a = att.get(p.id), l = leave.get(p.id);
    if (a && (a.check_in_at || a.check_in) && !a.check_out && !a.check_out_at) {
      const where = { ...base, location: a.loc };
      const b = breaks.get(p.id);
      if (b) return { ...where, status: "break" as const, detail: `${b.kind === "lunch" ? "Lunch" : "Short"} break, ${Math.max(0, Math.round(minutesSince(b.started_at)))} min` };
      if (a.away) return { ...where, status: "away" as const, detail: `Left ${a.loc ?? "the location"}` };
      if (a.check_in_at && (a.tracking_lost || minutesSince(a.last_ping_at ?? a.check_in_at) > HRM.trackingTimeoutMin)) {
        return { ...where, status: "unknown" as const, detail: "No location for a while" };
      }
      return { ...where, status: "available" as const, detail: `In since ${a.check_in ?? ""}` };
    }
    if (l) return { ...base, status: "leave" as const, detail: `${l.leave_type} until ${l.end_date}` };
    if (a && (a.check_out || a.check_out_at)) return { ...base, location: a.loc, status: "out" as const, detail: `${a.check_in ?? "?"}–${a.check_out ?? "?"}` };
    return { ...base, status: "not_in" as const, detail: home.has(p.id) ? "Working from home today" : "" };
  });
}
