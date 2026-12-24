"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/dal";
import type { SessionUser } from "../auth/session";
import { confirmEdit } from "../auth/reauth";
import { audit } from "../audit";
import { all, get, newId, now, run, tx } from "../db";
import { BREAK_LABEL, HRM } from "../hrm-config";
import {
  HOME_PREFIX, OTHER_PLACE, alertManagers, awayState, canCheckInAnywhere, canSeePersonal, checkPosition, distanceM, faceDistance, hrNow, isHr, minutesSince,
  openAttendance, openBreak, validDescriptor,
} from "../hrm";
import { moduleLevel } from "../roles";

type Fix = { lat: number; lng: number; accuracy: number };
type PunchInput = Fix & { descriptor?: number[] | null; photo?: string | null; update?: string };
export type PunchResult = { ok: boolean; error?: string };

const canLog = (u: SessionUser) => !["none", "view"].includes(moduleLevel(u.role, "attendance"));
const validFix = (f: Partial<Fix>): f is Fix =>
  typeof f.lat === "number" && typeof f.lng === "number" && Math.abs(f.lat) <= 90 && Math.abs(f.lng) <= 180 && typeof f.accuracy === "number";

function photoBytes(dataUrl: string | null | undefined) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl ?? "");
  if (!m) return null;
  const buf = Buffer.from(m[1], "base64");
  return buf.length > 1000 && buf.length < 400_000 && buf[0] === 0xff && buf[1] === 0xd8 ? buf : null;
}

/** Location and face checks shared by check-in and check-out. */
async function verify(user: SessionUser, input: PunchInput, what: "check in" | "check out", anywhere: boolean) {
  if (!validFix(input)) return { error: "Your location isn't available. Allow location access and try again." };
  const pos = checkPosition(user.id, input.lat, input.lng, input.accuracy, anywhere);
  if (!pos.ok) {
    await audit(user, `attendance.${what === "check in" ? "checkin" : "checkout"}.denied`, "attendance", null, {
      reason: "location", distance_m: pos.distance ?? null, accuracy_m: Math.round(input.accuracy),
      location: pos.location?.name ?? null, radius_m: pos.location?.radius_m ?? null,
      device_at: `${input.lat.toFixed(5)}, ${input.lng.toFixed(5)}`,
    });
    return { error: pos.error };
  }
  const place = pos.location?.name ?? OTHER_PLACE;
  if (HRM.faceRequired) {
    if (!validDescriptor(input.descriptor)) return { error: "No face was found. Look at the camera and try again." };
    const d = faceDistance(user.id, input.descriptor);
    if (d == null) return { error: "Enrol your Face ID first (Face ID page)." };
    if (d > HRM.faceThreshold) {
      await audit(user, "attendance.face.failed", "attendance", null, { action: what, distance: Math.round(d * 1000) / 1000 });
      alertManagers(user.id, `Face check failed: ${user.name} tried to ${what} at ${place}`, "/attendance", "A face check failed");
      return { error: "Your face didn't match your Face ID, so this wasn't recorded. Try again in good light; your manager has been told." };
    }
    if (!photoBytes(input.photo)) return { error: "The camera snapshot is missing. Try again." };
  }
  return { location: pos.location, place, distance: pos.distance };
}

export async function punchIn(input: PunchInput): Promise<PunchResult> {
  const user = await requireUser();
  if (!canLog(user)) return { ok: false, error: "Attendance isn't part of your access role." };
  if (openAttendance(user.id)) return { ok: false, error: "You're already checked in." };
  const anywhere = canCheckInAnywhere(user.id);
  const v = await verify(user, input, "check in", anywhere);
  if ("error" in v) return { ok: false, error: v.error };
  const { day, time } = hrNow();
  const existing = get<{ id: string; check_out: string | null }>("SELECT id, check_out FROM hr_attendance WHERE owner_id = ? AND date = ? AND deactivated_at IS NULL", user.id, day);
  if (existing?.check_out) return { ok: false, error: "You've already checked out today. Ask your manager or HR to correct the entry if needed." };
  const id = existing?.id ?? newId();
  const at = now();
  // At home on an approved work-from-home day: no work location; the entry points to the request and is marked Remote.
  // Someone who may check in anywhere and isn't at a work location has neither, and is Remote too.
  const at_ = v.location?.id ?? null;
  const home = !!at_?.startsWith(HOME_PREFIX);
  const locId = home ? null : at_, wfhId = home ? at_!.slice(HOME_PREFIX.length) : null;
  const status = locId ? "Present" : "Remote";
  tx(() => {
    if (existing) {
      run(`UPDATE hr_attendance SET check_in = ?, check_in_at = ?, location_id = ?, wfh_leave_id = ?, in_lat = ?, in_lng = ?, in_accuracy = ?, status = ?, anywhere = ?,
             last_ping_at = ?, away = 0, tracking_lost = 0, updated_at = datetime('now') WHERE id = ?`,
        time, at, locId, wfhId, input.lat, input.lng, input.accuracy, status, anywhere ? 1 : 0, at, id);
    } else {
      run(`INSERT INTO hr_attendance (id, owner_id, date, check_in, check_in_at, location_id, wfh_leave_id, in_lat, in_lng, in_accuracy, status, anywhere, last_ping_at, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, user.id, day, time, at, locId, wfhId, input.lat, input.lng, input.accuracy, status, anywhere ? 1 : 0, at, user.id);
    }
    const photo = photoBytes(input.photo);
    if (photo) run("INSERT INTO hr_photos (id, attendance_id, kind, data) VALUES (?, ?, 'in', ?)", newId(), id, photo);
    run("INSERT INTO hr_location_events (attendance_id, kind, lat, lng, accuracy, distance_m, note) VALUES (?, 'checkin', ?, ?, ?, ?, ?)",
      id, input.lat, input.lng, input.accuracy, v.distance, v.place);
  });
  await audit(user, "attendance.checkin", "attendance", id, { location: v.place, time, face: HRM.faceRequired });
  alertManagers(user.id, `${user.name} checked in at ${v.place} (${time})`, `/attendance/${id}`, "Check-in", undefined, false);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Ends the open break (if any) and adds its minutes to the day. */
function closeBreak(attendanceId: string) {
  const b = openBreak(attendanceId);
  if (!b) return null;
  const mins = Math.max(0, Math.round(minutesSince(b.started_at) * 10) / 10);
  run("UPDATE hr_breaks SET ended_at = ?, minutes = ? WHERE id = ?", now(), mins, b.id);
  const total = get<{ m: number }>("SELECT COALESCE(SUM(minutes), 0) m FROM hr_breaks WHERE attendance_id = ? AND ended_at IS NOT NULL", attendanceId)!.m;
  run("UPDATE hr_attendance SET break_minutes = ?, last_ping_at = ?, tracking_lost = 0 WHERE id = ?", Math.round(total), now(), attendanceId);
  return { ...b, minutes: mins };
}

export async function punchOut(input: PunchInput): Promise<PunchResult> {
  const user = await requireUser();
  if (!canLog(user)) return { ok: false, error: "Attendance isn't part of your access role." };
  const open = openAttendance(user.id);
  if (!open) return { ok: false, error: "You aren't checked in." };
  const update = String(input.update ?? "").trim();
  if (update.length < 10) return { ok: false, error: "Write what you did today (at least 10 characters)." };
  const v = await verify(user, input, "check out", !!open.anywhere || canCheckInAnywhere(user.id));
  if ("error" in v) return { ok: false, error: v.error };
  const { time } = hrNow();
  const at = now();
  tx(() => {
    closeBreak(open.id);
    const brk = get<{ m: number }>("SELECT COALESCE(SUM(minutes), 0) m FROM hr_breaks WHERE attendance_id = ?", open.id)!.m;
    const worked = Math.max(0, minutesSince(open.check_in_at, Date.parse(`${at.replace(" ", "T")}Z`)));
    run(`UPDATE hr_attendance SET check_out = ?, check_out_at = ?, out_lat = ?, out_lng = ?, out_accuracy = ?, daily_update = ?,
           hours = ?, break_minutes = ?, net_hours = ?, away = 0, updated_at = datetime('now') WHERE id = ?`,
      time, at, input.lat, input.lng, input.accuracy, update.slice(0, 4000),
      Math.round((worked / 60) * 100) / 100, Math.round(brk), Math.round((Math.max(0, worked - brk) / 60) * 100) / 100, open.id);
    const photo = photoBytes(input.photo);
    if (photo) run("INSERT INTO hr_photos (id, attendance_id, kind, data) VALUES (?, ?, 'out', ?)", newId(), open.id, photo);
    run("INSERT INTO hr_location_events (attendance_id, kind, lat, lng, accuracy, distance_m, note) VALUES (?, 'checkout', ?, ?, ?, ?, ?)",
      open.id, input.lat, input.lng, input.accuracy, v.distance, v.place);
  });
  const row = get<{ net_hours: number; break_minutes: number }>("SELECT net_hours, break_minutes FROM hr_attendance WHERE id = ?", open.id)!;
  await audit(user, "attendance.checkout", "attendance", open.id, { location: v.place, time, net_hours: row.net_hours });
  alertManagers(user.id, `${user.name} checked out (${row.net_hours} h net, ${row.break_minutes} min break)`, `/attendance/${open.id}`,
    "Check-out and daily update", `What ${user.name.split(/\s+/)[0]} did today:\n\n${update.slice(0, 1500)}`, false);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function startBreak(kind: "lunch" | "short"): Promise<PunchResult> {
  const user = await requireUser();
  if (kind !== "lunch" && kind !== "short") return { ok: false, error: "Unknown break." };
  const open = openAttendance(user.id);
  if (!open) return { ok: false, error: "Check in first." };
  if (openBreak(open.id)) return { ok: false, error: "You're already on a break." };
  if (kind === "lunch" && get("SELECT 1 FROM hr_breaks WHERE attendance_id = ? AND kind = 'lunch'", open.id)) {
    return { ok: false, error: "You've already had your lunch break today." };
  }
  const id = newId();
  run("INSERT INTO hr_breaks (id, attendance_id, owner_id, kind, started_at) VALUES (?, ?, ?, ?, ?)", id, open.id, user.id, kind, now());
  run("INSERT INTO hr_location_events (attendance_id, kind, note) VALUES (?, 'break', ?)", open.id, `${BREAK_LABEL[kind]} started`);
  await audit(user, "attendance.break.start", "attendance", open.id, { kind });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function endBreak(): Promise<PunchResult> {
  const user = await requireUser();
  const open = openAttendance(user.id);
  if (!open) return { ok: false, error: "You aren't checked in." };
  const b = closeBreak(open.id);
  if (!b) return { ok: false, error: "You aren't on a break." };
  run("INSERT INTO hr_location_events (attendance_id, kind, note) VALUES (?, 'break', ?)", open.id, `${BREAK_LABEL[b.kind]} ended after ${Math.round(b.minutes)} min`);
  await audit(user, "attendance.break.end", "attendance", open.id, { kind: b.kind, minutes: Math.round(b.minutes) });
  revalidatePath("/", "layout");
  return { ok: true };
}

export type PingResult = { tracking: boolean; away?: boolean; onBreak?: boolean; distance?: number; location?: string };

/** The browser's location every minute while checked in. Alerts the manager when the person leaves or comes back. */
export async function ping(fix: Fix): Promise<PingResult> {
  const user = await requireUser();
  const open = openAttendance(user.id);
  if (!open) return { tracking: false };
  if (!validFix(fix)) return { tracking: true };
  const at = now();
  const wasLost = !!open.tracking_lost;
  run("UPDATE hr_attendance SET last_ping_at = ?, tracking_lost = 0 WHERE id = ?", at, open.id);
  // Someone who may be anywhere is never "away": the location is still recorded, without alerts.
  const anywhere = !!open.anywhere || canCheckInAnywhere(user.id);
  if (anywhere && open.away) run("UPDATE hr_attendance SET away = 0 WHERE id = ?", open.id);
  const loc = anywhere ? null : open.location_id ? get<{ name: string; latitude: number; longitude: number; radius_m: number }>(
    "SELECT name, latitude, longitude, radius_m FROM hr_locations WHERE id = ?", open.location_id)
    : open.wfh_leave_id ? get<{ name: string; latitude: number; longitude: number; radius_m: number }>(
      "SELECT 'Home' name, home_lat latitude, home_lng longitude, ? radius_m FROM hr_leave WHERE id = ? AND home_lat IS NOT NULL", HRM.homeRadiusM, open.wfh_leave_id) ?? null
    : null;
  const dist = loc ? Math.round(distanceM(fix.lat, fix.lng, loc.latitude, loc.longitude)) : null;
  if (wasLost) {
    run("INSERT INTO hr_location_events (attendance_id, kind, lat, lng, accuracy, distance_m, note) VALUES (?, 'found', ?, ?, ?, ?, 'Location received again')",
      open.id, fix.lat, fix.lng, fix.accuracy, dist);
  }
  const brk = openBreak(open.id);
  // Breaks pause the away check; a very rough fix (over 250 m) can't decide it either.
  if (brk || !loc || dist == null || fix.accuracy > 250) {
    run("INSERT INTO hr_location_events (attendance_id, kind, lat, lng, accuracy, distance_m, note) VALUES (?, 'ping', ?, ?, ?, ?, ?)",
      open.id, fix.lat, fix.lng, fix.accuracy, dist, brk ? "On a break" : fix.accuracy > 250 ? "Low accuracy" : null);
    return { tracking: true, onBreak: !!brk, away: !anywhere && !!open.away, distance: dist ?? undefined, location: loc?.name };
  }
  const away = awayState(!!open.away, dist, loc.radius_m, fix.accuracy);
  if (away !== !!open.away) {
    run(`UPDATE hr_attendance SET away = ?, away_count = away_count + ? WHERE id = ?`, away ? 1 : 0, away ? 1 : 0, open.id);
    run("INSERT INTO hr_location_events (attendance_id, kind, lat, lng, accuracy, distance_m, note) VALUES (?, ?, ?, ?, ?, ?, ?)",
      open.id, away ? "away" : "back", fix.lat, fix.lng, fix.accuracy, dist, away ? `Left ${loc.name}` : `Back at ${loc.name}`);
    await audit(user, away ? "attendance.away" : "attendance.back", "attendance", open.id, { distance_m: dist, location: loc.name });
    alertManagers(user.id,
      away ? `${user.name} left ${loc.name} while checked in (about ${dist.toLocaleString("en-US")} m away)` : `${user.name} is back at ${loc.name}`,
      `/attendance/${open.id}`, away ? "Away from the work location" : "Back at the work location", undefined, away);
  } else {
    run("INSERT INTO hr_location_events (attendance_id, kind, lat, lng, accuracy, distance_m) VALUES (?, 'ping', ?, ?, ?, ?)",
      open.id, fix.lat, fix.lng, fix.accuracy, dist);
  }
  if (away !== !!open.away) revalidatePath("/", "layout");
  return { tracking: true, away, distance: dist, location: loc.name };
}

/* ---------------- Face ID ---------------- */

/** Enrol once, from several samples. Only a manager or HR can reset it afterwards. */
export async function enrolFace(samples: number[][]): Promise<PunchResult> {
  const user = await requireUser();
  if (get("SELECT 1 FROM hr_faces WHERE user_id = ?", user.id)) return { ok: false, error: "Your Face ID is already enrolled. Ask your manager to reset it." };
  const good = (Array.isArray(samples) ? samples : []).filter(validDescriptor).slice(0, 10);
  if (good.length < 3) return { ok: false, error: "Not enough clear samples. Try again in good light." };
  // The samples must all be the same person.
  for (let i = 1; i < good.length; i++) {
    let s = 0;
    for (let k = 0; k < 128; k++) s += (good[i][k] - good[0][k]) ** 2;
    if (Math.sqrt(s) > HRM.faceThreshold + 0.1) return { ok: false, error: "The samples didn't look like the same face. Try again, alone in front of the camera." };
  }
  run("INSERT INTO hr_faces (user_id, descriptors, samples) VALUES (?, ?, ?)", user.id, JSON.stringify(good.map((d) => d.map((x) => Math.round(x * 1e6) / 1e6))), good.length);
  await audit(user, "face.enrol", "face-id", user.id, { samples: good.length });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Manager (anyone above them in the Organogram) or HR: clear someone's Face ID so they can enrol again. Needs the password. */
export async function resetFace(userId: string, fd: FormData) {
  const user = await requireUser();
  const back = (m: string): never => redirect(`/face-id?msg=${encodeURIComponent(m)}`);
  const target = get<{ name: string }>("SELECT name FROM users WHERE id = ?", userId);
  if (!target) back("Person not found.");
  const above = !!get(`WITH RECURSIVE up(id) AS (SELECT manager_id FROM users WHERE id = ? UNION SELECT u.manager_id FROM users u JOIN up ON u.id = up.id)
                       SELECT 1 FROM up WHERE id = ?`, userId, user.id);
  if (userId === user.id || !(isHr(user.role) || above)) back("Only their manager or HR can reset someone's Face ID.");
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "face-id", userId))) back("Not reset: that password isn't right.");
  run("DELETE FROM hr_faces WHERE user_id = ?", userId);
  await audit(user, "face.reset", "face-id", userId, { employee: target!.name });
  revalidatePath("/face-id");
  back(`${target!.name}'s Face ID was reset. They can enrol again from the Face ID page.`);
}

/* ---------------- personal details ---------------- */

export type Contact = { name: string; relationship: string; phone: string; alt_phone: string; address: string };

export async function savePersonal(userId: string, fd: FormData) {
  const user = await requireUser();
  const page = `/my-details${userId === user.id ? "" : `?user=${encodeURIComponent(userId)}`}`;
  const back = (m: string, ok = false): never => redirect(`${page}${page.includes("?") ? "&" : "?"}${ok ? "ok" : "msg"}=${encodeURIComponent(m)}`);
  // Only the person and HR can change them (their manager can only look).
  if (!(userId === user.id || isHr(user.role)) || !canSeePersonal(user, userId)) back("Only the employee or HR can change these details.");
  const s = (k: string, max = 500) => String(fd.get(k) ?? "").trim().slice(0, max);
  const blood = s("blood_group", 10);
  const local = s("local_address", 1000);
  const same = fd.get("same_as_local") === "on";
  const permanent = same ? local : s("permanent_address", 1000);
  const contacts: Contact[] = [];
  for (let i = 0; i < 5; i++) {
    const c = { name: s(`c${i}_name`, 120), relationship: s(`c${i}_relationship`, 60), phone: s(`c${i}_phone`, 40), alt_phone: s(`c${i}_alt_phone`, 40), address: s(`c${i}_address`, 500) };
    if (!c.name && !c.phone && !c.relationship && !c.alt_phone && !c.address) continue;
    if (!c.name || !c.phone || !c.relationship) back(`Contact ${i + 1}: give a name, relationship and phone number.`);
    contacts.push(c);
  }
  if (!local) back("Enter the local / current address.");
  if (!permanent) back("Enter the permanent address, or tick \"Same as local address\".");
  if (!contacts.length) back("Add at least one family or emergency contact.");
  run(`INSERT INTO hr_personal (user_id, blood_group, local_address, permanent_address, same_as_local, contacts, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?)
       ON CONFLICT(user_id) DO UPDATE SET blood_group = excluded.blood_group, local_address = excluded.local_address,
         permanent_address = excluded.permanent_address, same_as_local = excluded.same_as_local, contacts = excluded.contacts,
         updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    userId, blood || null, local, permanent, same ? 1 : 0, JSON.stringify(contacts), user.id);
  await audit(user, "personal.update", "personal-details", userId, { contacts: contacts.length });
  revalidatePath("/", "layout");
  back("Saved.", true);
}

/* ---------------- notifications for the browser ---------------- */

/** New notifications since this id, for browser alerts (polled every 20 s). */
export async function newNotices(afterId: number) {
  const user = await requireUser();
  return all<{ id: number; title: string; href: string | null }>(
    "SELECT id, title, href FROM notifications WHERE user_id = ? AND id > ? AND read = 0 ORDER BY id LIMIT 10", user.id, Number(afterId) || 0);
}

/** Used by the tracker on every page: is this person checked in, and on a break? */
export async function trackingState() {
  const user = await requireUser();
  const open = openAttendance(user.id);
  return { active: !!open, onBreak: !!(open && openBreak(open.id)) };
}

/**
 * Work location form: the street address at these coordinates, from OpenStreetMap (Nominatim).
 * Used by HR for work locations and by anyone for their work-from-home address. Returns null if the lookup fails, so the address can still be typed.
 */
export async function addressAt(lat: number, lng: number): Promise<string | null> {
  await requireUser();
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`;
    const res = await fetch(url, { headers: { "User-Agent": "method365-crm (work location lookup)", "Accept-Language": "en" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) return null;
    const j = (await res.json()) as { display_name?: string; address?: Record<string, string> };
    const a = j.address;
    if (!a) return j.display_name ?? null;
    // The building or business at the spot (when the map knows it), then house number and street.
    const place = a.building ?? a.office ?? a.amenity ?? a.shop ?? a.commercial ?? a.industrial ?? a.house_name;
    const street = [a.house_number, a.road ?? a.pedestrian ?? a.footway ?? a.residential].filter(Boolean).join(" ");
    const area = a.suburb ?? a.neighbourhood ?? a.quarter ?? a.city_district;
    const city = a.city ?? a.town ?? a.village ?? a.hamlet ?? a.municipality ?? a.county;
    const region = [a.state, a.postcode].filter(Boolean).join(" ");
    const parts = [place, street, area, city, region, a.country].filter((p, i, all) => p && all.indexOf(p) === i);
    return parts.length ? parts.join(", ") : j.display_name ?? null;
  } catch {
    return null;
  }
}

export type Place = { label: string; lat: number; lng: number };
const gq = globalThis as unknown as { __geoLast?: number };

/** Find places matching a typed address (work locations, and work-from-home addresses) (OpenStreetMap), best match first. At most one lookup a second, as the service asks. */
export async function findPlaces(query: string): Promise<{ places: Place[]; error?: string }> {
  await requireUser();
  const q = String(query ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (q.length < 3) return { places: [], error: "Type more of the address." };
  const wait = (gq.__geoLast ?? 0) + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  gq.__geoLast = Date.now();
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, { headers: { "User-Agent": "method365-crm (work location lookup)", "Accept-Language": "en" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) return { places: [], error: "The map service didn't answer. Try again in a moment." };
    const rows = (await res.json()) as { display_name?: string; lat?: string; lon?: string }[];
    const places = rows.map((r) => ({ label: String(r.display_name ?? ""), lat: Number(r.lat), lng: Number(r.lon) }))
      .filter((p) => p.label && Number.isFinite(p.lat) && Number.isFinite(p.lng));
    return places.length ? { places } : { places, error: "No place found for that address. Try a shorter one, e.g. street, city, country." };
  } catch {
    return { places: [], error: "The map service didn't answer. Try again in a moment." };
  }
}
