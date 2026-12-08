"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "../auth/dal";
import { confirmEdit } from "../auth/reauth";
import { audit } from "../audit";
import { get, newId, run } from "../db";
import { EMPLOYEE_STATUSES, EMPLOYMENT_TYPES } from "../config";
import { isHr } from "../hrm";
import { nextNumber } from "../settings";
import type { AdminState } from "./admin";

/** HR details kept for each user (one person = one user). Stored in hr_employees, linked by user_id. */
const FIELDS = ["employment_type", "status", "joining_date", "leaving_date", "phone", "date_of_birth", "address", "emergency_contact", "emergency_phone", "location_id", "notes"] as const;
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));

/** HR / Super Admin: save the HR details on a user's page. Asks for the password; changes go in the audit trail. */
export async function saveHrDetails(userId: string, _: AdminState, fd: FormData): Promise<AdminState> {
  const me = await requireUser();
  if (!isHr(me.role)) return { error: "Only HR can change HR details." };
  const u = get<{ name: string; email: string; manager_id: string | null }>("SELECT name, email, manager_id FROM users WHERE id = ? AND is_system = 0", userId);
  if (!u) return { error: "User not found." };
  const emp = get<Record<string, unknown> & { id: string }>("SELECT * FROM hr_employees WHERE user_id = ? AND deactivated_at IS NULL ORDER BY created_at LIMIT 1", userId);
  if (!(await confirmEdit(me, fd.get("$confirm_password"), "employees", emp?.id ?? null))) return { error: "Not saved: that password isn't right." };

  const v: Record<string, string | null> = {};
  for (const k of FIELDS) v[k] = String(fd.get(k) ?? "").trim().slice(0, k === "address" || k === "notes" ? 2000 : 200) || null;
  if (v.employment_type && !EMPLOYMENT_TYPES.includes(v.employment_type)) return { error: "Choose an employment type." };
  v.status = v.status && EMPLOYEE_STATUSES.includes(v.status) ? v.status : "Active";
  for (const k of ["joining_date", "leaving_date", "date_of_birth"] as const) if (v[k] && !isDate(v[k]!)) return { error: "Use the date picker for dates." };
  if (v.joining_date && v.leaving_date && v.leaving_date < v.joining_date) return { error: "The leaving date is before the joining date." };
  if (v.location_id && !get("SELECT 1 FROM hr_locations WHERE id = ? AND deactivated_at IS NULL", v.location_id)) return { error: "That work location isn't available any more." };

  const changed = FIELDS.filter((k) => (emp?.[k] ?? null) !== v[k]);
  if (emp && !changed.length) return { ok: "No changes." };
  let id = emp?.id;
  if (id) {
    run(`UPDATE hr_employees SET ${FIELDS.map((k) => `${k} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ?`, ...FIELDS.map((k) => v[k]), id);
  } else {
    id = newId();
    const [first, ...rest] = u.name.trim().split(/\s+/);
    run(`INSERT INTO hr_employees (id, number, first_name, last_name, user_id, manager_id, work_email, ${FIELDS.join(", ")}) VALUES (?, ?, ?, ?, ?, ?, ?, ${FIELDS.map(() => "?").join(", ")})`,
      id, nextNumber("employees"), first || u.name, rest.join(" ") || null, userId, u.manager_id, u.email, ...FIELDS.map((k) => v[k]));
  }
  // Sensitive values (date of birth, phone, address) are recorded as "changed", not copied into the audit trail.
  await audit(me, "employee.hr_details", "employees", id!, { employee: userId, changed: changed.join(", ") });
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/directory");
  return { ok: "HR details saved." };
}
