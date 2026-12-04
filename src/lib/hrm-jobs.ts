import "server-only";
import { all, run } from "./db";
import { BREAK_LABEL, HRM } from "./hrm-config";
import { alertManagers, minutesSince } from "./hrm";
import { notify } from "./notify";

const g = globalThis as unknown as { __hrmJobs?: NodeJS.Timeout };

/** Every minute: tell managers when a checked-in person's location stops arriving, and when a break runs over. */
export function startHrmJobs() {
  if (g.__hrmJobs) return;
  g.__hrmJobs = setInterval(() => { try { runHrmChecks(); } catch (e) { console.error("[hrm-jobs]", e); } }, 60_000);
  g.__hrmJobs.unref?.();
}

export function runHrmChecks(at = Date.now()) {
  // Tracking lost: checked in, not on a break, no location for TRACKING_TIMEOUT_MIN. Once until a location arrives again.
  const open = all<{ id: string; owner_id: string; name: string; last_ping_at: string | null; check_in_at: string }>(
    `SELECT a.id, a.owner_id, u.name, a.last_ping_at, a.check_in_at FROM hr_attendance a JOIN users u ON u.id = a.owner_id
      WHERE a.check_in_at IS NOT NULL AND a.check_out_at IS NULL AND a.tracking_lost = 0 AND a.deactivated_at IS NULL
        AND a.check_in_at >= datetime('now', '-20 hours')
        AND NOT EXISTS (SELECT 1 FROM hr_breaks b WHERE b.attendance_id = a.id AND b.ended_at IS NULL)`);
  for (const a of open) {
    if (minutesSince(a.last_ping_at ?? a.check_in_at, at) < HRM.trackingTimeoutMin) continue;
    run("UPDATE hr_attendance SET tracking_lost = 1 WHERE id = ?", a.id);
    run("INSERT INTO hr_location_events (attendance_id, kind, note) VALUES (?, 'lost', ?)", a.id, `No location for ${HRM.trackingTimeoutMin} min`);
    run("INSERT INTO audit_log (user_id, action, entity, entity_id, detail) VALUES (NULL, 'attendance.tracking_lost', 'attendance', ?, ?)",
      a.id, JSON.stringify({ employee: a.name, minutes: HRM.trackingTimeoutMin }));
    alertManagers(a.owner_id, `Tracking lost: no location from ${a.name} for ${HRM.trackingTimeoutMin} minutes while checked in`, `/attendance/${a.id}`, "Tracking lost");
  }
  // Break overrun: once per break, to the manager and a reminder to the employee.
  const breaks = all<{ id: string; attendance_id: string; owner_id: string; name: string; kind: string; started_at: string }>(
    `SELECT b.id, b.attendance_id, b.owner_id, u.name, b.kind, b.started_at FROM hr_breaks b JOIN users u ON u.id = b.owner_id
      WHERE b.ended_at IS NULL AND b.overrun_notified = 0 AND b.started_at >= datetime('now', '-20 hours')`);
  for (const b of breaks) {
    const limit = b.kind === "lunch" ? HRM.lunchMaxMin : HRM.shortMaxMin;
    if (minutesSince(b.started_at, at) < limit) continue;
    run("UPDATE hr_breaks SET overrun_notified = 1 WHERE id = ?", b.id);
    run("INSERT INTO hr_location_events (attendance_id, kind, note) VALUES (?, 'overrun', ?)", b.attendance_id, `${BREAK_LABEL[b.kind]} over ${limit} min`);
    alertManagers(b.owner_id, `${b.name}'s ${BREAK_LABEL[b.kind].toLowerCase()} has gone over ${limit} minute${limit === 1 ? "" : "s"}`, `/attendance/${b.attendance_id}`, "A break ran over");
    notify(b.owner_id, `Your ${BREAK_LABEL[b.kind].toLowerCase()} has gone over ${limit} minute${limit === 1 ? "" : "s"}. End it on HRM home when you're back.`, "/hrm", { heading: "Break reminder", email: false });
  }
}
