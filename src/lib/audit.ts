import "server-only";
import { headers } from "next/headers";
import { get, run } from "./db";

export async function clientIp() {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null;
  } catch {
    return null;
  }
}

async function userAgent() {
  try { return (await headers()).get("user-agent")?.slice(0, 300) ?? null; } catch { return null; }
}

/** Records that belong to one employee: the table and column that says whose it is. Used to fill in "affected employee". */
const OWNER: Record<string, [string, string]> = {
  attendance: ["hr_attendance", "owner_id"], "leave-requests": ["hr_leave", "owner_id"], timesheet: ["hr_timesheets", "owner_id"],
  payslips: ["hr_payslips", "owner_id"], expense: ["hr_expenses", "owner_id"], "hr-document": ["hr_documents", "owner_id"],
  "hr-file": ["hr_files", "owner_id"], asset: ["hr_assets", "holder_id"], "asset-request": ["hr_asset_requests", "owner_id"],
  "asset-ticket": ["hr_asset_tickets", "owner_id"], employees: ["hr_employees", "user_id"], users: ["users", "id"],
  "face-id": ["users", "id"], "personal-details": ["users", "id"],
};

/** Failed or refused attempts, by the action's name. */
export const FAILED_ACTION = /(\.failed|\.denied|mismatch|\.locked|otp_failed)$/;

function subjectOf(userId: string | null, entity: string | null, entityId: string | null, d: Record<string, unknown> | null) {
  const emp = d && typeof d.employee === "string" ? d.employee : null;
  if (emp && get("SELECT 1 FROM users WHERE id = ?", emp)) return emp;
  const o = entity ? OWNER[entity] : undefined;
  if (o && entityId) {
    try {
      const r = get<{ v: string | null }>(`SELECT ${o[1]} v FROM ${o[0]} WHERE id = ?`, entityId);
      if (r?.v) return r.v;
    } catch { /* table not there */ }
  }
  return userId || null;
}

/**
 * Appends to the audit trail (append-only: the database refuses edits and deletes). Besides the action, it keeps the
 * user's role, the employee the record is about, success or failure (with the reason), the IP address and the device.
 * Never pass passwords, face data, photos or file contents in `detail`.
 */
export async function audit(
  user: { id: string; email: string } | null,
  action: string,
  entity?: string | null,
  entityId?: string | null,
  detail?: string | Record<string, unknown> | null,
) {
  const d = detail && typeof detail === "object" ? detail : null;
  const role = user?.id ? get<{ role: string }>("SELECT role FROM users WHERE id = ?", user.id)?.role ?? null : null;
  const failed = FAILED_ACTION.test(action);
  const error = failed ? String(d?.reason ?? d?.error ?? (typeof detail === "string" ? detail : "") ?? "").slice(0, 300) || null : null;
  run(
    "INSERT INTO audit_log(user_id, user_email, action, entity, entity_id, detail, ip, role, subject_id, result, error, user_agent) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    user?.id ?? null,
    user?.email ?? null,
    action,
    entity ?? null,
    entityId ?? null,
    detail == null ? null : typeof detail === "string" ? detail : JSON.stringify(detail),
    await clientIp(),
    role,
    subjectOf(user?.id ?? null, entity ?? null, entityId ?? null, d),
    failed ? "failed" : "ok",
    error,
    await userAgent(),
  );
}
