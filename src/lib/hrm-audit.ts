import "server-only";
import { all, get } from "./db";
import type { SessionUser } from "./auth/session";
import { hasReports, isHr } from "./hrm";
import { TEAM_SQL } from "./records";
import { roleLabel } from "./roles";

/** The HRM audit trail is for HR / admins (everything) and managers (themselves and their team). */
export const canSeeAuditTrail = (user: SessionUser) => isHr(user.role) || hasReports(user.id);

/** Which HRM area an audit entry belongs to; CRM entries get no module and stay out of this trail. */
const MODULE_SQL = `CASE
  WHEN a.entity IS NULL AND (a.action LIKE 'login%' OR a.action = 'logout' OR a.action LIKE 'password%' OR a.action LIKE '2fa%') THEN 'Sign-in'
  WHEN a.entity = 'attendance' THEN 'Attendance'
  WHEN a.entity IN ('leave-requests', 'holidays', 'leave-policy') THEN 'Leave'
  WHEN a.entity IN ('timesheet', 'projects') THEN 'Timesheets'
  WHEN a.entity = 'payslips' THEN 'Payroll'
  WHEN a.entity IN ('expense', 'expenses') THEN 'Expenses'
  WHEN a.entity IN ('hr-document', 'hr-file') THEN 'Documents'
  WHEN a.entity IN ('asset', 'assets', 'asset-request', 'asset-ticket') THEN 'Assets'
  WHEN a.entity IN ('employees', 'departments', 'personal-details', 'users') THEN 'Employees'
  WHEN a.entity = 'work-locations' THEN 'Locations'
  WHEN a.entity = 'face-id' THEN 'Face ID'
  WHEN a.entity = 'playbook' THEN 'Training'
END`;
export const AUDIT_MODULES = ["Sign-in", "Attendance", "Leave", "Timesheets", "Payroll", "Expenses", "Documents", "Assets", "Employees", "Locations", "Face ID", "Training"];

/** Older entries (before these columns existed) fall back to the employee named in the detail, or the user who acted. */
const SUBJECT_SQL = `COALESCE(a.subject_id, CASE WHEN json_valid(a.detail) THEN json_extract(a.detail, '$.employee') END, NULLIF(a.user_id, ''))`;
const RESULT_SQL = `COALESCE(a.result, CASE WHEN a.action LIKE '%.failed' OR a.action LIKE '%.denied' OR a.action LIKE '%mismatch' OR a.action LIKE '%.locked' OR a.action LIKE '%otp_failed' THEN 'failed' ELSE 'ok' END)`;

export type AuditFilter = { from: string; to: string; employee?: string; module?: string; result?: string; q?: string };
export type AuditRow = {
  id: number; created_at: string; user_id: string | null; user_name: string | null; user_email: string | null; role: string | null; action: string;
  module: string; entity: string | null; entity_id: string | null; subject_id: string | null; subject_name: string | null; detail: string | null;
  result: string; error: string | null; ip: string | null; user_agent: string | null;
};

function where(user: SessionUser, f: AuditFilter) {
  const w = [`${MODULE_SQL} IS NOT NULL`, "a.created_at >= ?", "a.created_at < datetime(?, '+1 day')"];
  const p: (string | number)[] = [`${f.from} 00:00:00`, f.to];
  if (!isHr(user.role)) {
    // Managers: entries by or about themselves and the people under them in the Organogram.
    w.push(`(${SUBJECT_SQL} = ? OR a.user_id = ? OR ${SUBJECT_SQL} IN (${TEAM_SQL}) OR a.user_id IN (${TEAM_SQL}))`);
    p.push(user.id, user.id, user.id, user.id);
  }
  if (f.employee) { w.push(`(${SUBJECT_SQL} = ? OR a.user_id = ?)`); p.push(f.employee, f.employee); }
  if (f.module) { w.push(`${MODULE_SQL} = ?`); p.push(f.module); }
  if (f.result === "ok" || f.result === "failed") { w.push(`${RESULT_SQL} = ?`); p.push(f.result); }
  if (f.q) {
    const like = `%${f.q}%`;
    w.push("(a.action LIKE ? OR a.detail LIKE ? OR a.user_email LIKE ? OR a.entity_id LIKE ? OR a.ip LIKE ? OR u.name LIKE ? OR s.name LIKE ?)");
    p.push(like, like, like, like, like, like, like);
  }
  return { sql: w.join(" AND "), p };
}

const FROM = `FROM audit_log a LEFT JOIN users u ON u.id = a.user_id LEFT JOIN users s ON s.id = ${SUBJECT_SQL}`;

export function auditRows(user: SessionUser, f: AuditFilter, limit = 100, offset = 0): AuditRow[] {
  const { sql, p } = where(user, f);
  return all<AuditRow>(
    `SELECT a.id, a.created_at, a.user_id, CASE WHEN u.is_system = 1 THEN 'System' ELSE u.name END user_name,
            CASE WHEN u.is_system = 1 THEN NULL ELSE a.user_email END user_email, COALESCE(a.role, u.role) role, a.action,
            ${MODULE_SQL} module, a.entity, a.entity_id, ${SUBJECT_SQL} subject_id, s.name subject_name, a.detail,
            ${RESULT_SQL} result, a.error, a.ip, a.user_agent
       ${FROM} WHERE ${sql} ORDER BY a.id DESC LIMIT ? OFFSET ?`, ...p, limit, offset);
}

export function auditCount(user: SessionUser, f: AuditFilter) {
  const { sql, p } = where(user, f);
  return get<{ n: number; failed: number }>(`SELECT COUNT(*) n, SUM(${RESULT_SQL} = 'failed') failed ${FROM} WHERE ${sql}`, ...p) ?? { n: 0, failed: 0 };
}

/* ---------- display ---------- */

const ACTIONS: Record<string, string> = {
  "login.success": "Signed in", "login.failed": "Sign-in failed", "login.locked": "Account locked", "login.otp_failed": "Wrong sign-in code", logout: "Signed out",
  "password.change": "Changed password", "2fa.enable": "Turned on two-factor sign-in",
  "attendance.checkin": "Checked in", "attendance.checkout": "Checked out", "attendance.checkin.denied": "Check-in refused",
  "attendance.checkout.denied": "Check-out refused", "attendance.face.failed": "Face match failed", "attendance.break.start": "Started a break",
  "attendance.break.end": "Ended a break", "attendance.away": "Left the location", "attendance.back": "Back at the location",
  "attendance.tracking_lost": "Tracking lost", "face.enrol": "Enrolled Face ID", "face.reset": "Reset Face ID", "location.assign": "Set check-in location", "employee.hr_details": "Changed HR details", "location.assign_bulk": "Set check-in location for many people",
  "personal.update": "Updated personal details", "personal.view": "Viewed personal details",
  "file.view": "Opened a file", "file.view.denied": "File access refused", "document.upload": "Uploaded a document", "document.delete": "Removed a document",
  "timesheet.submit": "Submitted a timesheet", "timesheet.resubmit": "Resubmitted a timesheet", "timesheet.approved": "Approved a timesheet", "timesheet.rejected": "Rejected a timesheet",
  "leave.policy": "Changed the leave policy", "expense.submit": "Submitted an expense", "expense.approved": "Approved an expense", "expense.rejected": "Rejected an expense",
  "expense.reimburse": "Marked an expense reimbursed", "expense.payment_proof": "Added expense payment proof", "expense.received": "Confirmed an expense payment was received", "expense.not_received": "Said an expense payment wasn't received", "expense.withdraw": "Withdrew an expense", "payslip.pdf": "Attached a payslip PDF",
  "asset.create": "Added an asset", "asset.update": "Edited an asset", "asset.assign": "Assigned an asset", "asset.return": "Marked an asset returned",
  "asset.received": "Confirmed receiving an asset", "asset.mismatch": "Asset model mismatch",
  "asset_request.submit": "Requested an asset", "asset_request.approved": "Approved an asset request", "asset_request.rejected": "Rejected an asset request",
  "asset_request.withdraw": "Withdrew an asset request", "asset_request.escalated": "Asset request escalated",
  "asset_ticket.raise": "Raised a damage ticket", "asset_ticket.update": "Updated a damage ticket",
  create: "Created", update: "Updated", delete: "Deleted", deactivate: "Deactivated", export: "Exported CSV", "update.denied": "Edit refused",
  "user.create": "Created a user", "user.update": "Updated a user", "user.role": "Changed a user's role", "user.reporting_line": "Changed a reporting line",
  "user.reset_password": "Reset a password", "user.unlock": "Unlocked a user", "user.sign_out": "Signed a user out",
};
export const actionLabel = (a: string) => ACTIONS[a] ?? a.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** A short "key: value · …" summary of what changed; ids and long values are left out. */
export function summary(detail: string | null) {
  if (!detail) return "";
  let d: unknown;
  try { d = JSON.parse(detail); } catch { return detail.slice(0, 200); }
  if (!d || typeof d !== "object") return String(d).slice(0, 200);
  return Object.entries(d as Record<string, unknown>)
    .filter(([k, v]) => v != null && v !== "" && k !== "employee" && !(typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)))
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`.slice(0, 120))
    .join(" · ").slice(0, 300);
}

/** "Chrome on Windows", "Safari on iPhone"… from the browser's user agent. */
export function device(ua: string | null) {
  if (!ua) return "";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /curl|node|python/i.test(ua) ? "Script" : "Browser";
  return os ? `${br} on ${os}` : br;
}

export const roleName = (r: string | null) => (r ? roleLabel(r) : "");
