"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/dal";
import { confirmEdit } from "../auth/reauth";
import { audit } from "../audit";
import { get, newId, run } from "../db";
import { isHr } from "../hrm";
import { notify } from "../notify";
import { inMyTeam } from "../records";
import { nextNumber } from "../settings";

/**
 * Check-in location: set where one person may check in (blank = any work location).
 * Super Admin (Users list) for anyone; a team leader (Team directory → My team) for the people in their team, not themselves.
 */
export async function assignLocation(fd: FormData) {
  const user = await requireUser();
  const userId = String(fd.get("user_id") ?? "");
  const locationId = String(fd.get("location_id") ?? "") || null;
  const ret = String(fd.get("return") ?? "");
  const page = /^\/(admin\/users|directory|settings)(\?|$)/.test(ret) ? ret : "/directory?tab=team";
  const back = (m: string, ok = false): never => redirect(`${page}${page.includes("?") ? "&" : "?"}${ok ? "ok" : "msg"}=${encodeURIComponent(m)}`);

  const target = get<{ name: string; email: string | null; manager_id: string | null }>(
    "SELECT name, email, manager_id FROM users WHERE id = ? AND active = 1 AND is_system = 0", userId);
  if (!target) back("Person not found.");
  if (!(isHr(user.role) || (userId !== user.id && inMyTeam(user, userId)))) back("You can only set locations for people in your team.");
  const loc = locationId ? get<{ name: string }>("SELECT name FROM hr_locations WHERE id = ? AND deactivated_at IS NULL", locationId) : null;
  if (locationId && !loc) back("That work location isn't available any more.");

  const emp = get<{ id: string; location_id: string | null }>(
    "SELECT id, location_id FROM hr_employees WHERE user_id = ? AND deactivated_at IS NULL ORDER BY created_at LIMIT 1", userId);
  if ((emp?.location_id ?? null) === locationId) back(`No change for ${target!.name}.`, true);
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "employees", emp?.id ?? null))) back("Not saved: that password isn't right.");

  const before = emp?.location_id ? get<{ name: string }>("SELECT name FROM hr_locations WHERE id = ?", emp.location_id)?.name ?? null : null;
  let empId = emp?.id;
  if (empId) {
    run("UPDATE hr_employees SET location_id = ?, updated_at = datetime('now') WHERE id = ?", locationId, empId);
  } else {
    // No employee record yet: start one from their login so the location sticks.
    empId = newId();
    const [first, ...rest] = target!.name.trim().split(/\s+/);
    run(`INSERT INTO hr_employees (id, number, first_name, last_name, user_id, manager_id, work_email, status, location_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?)`,
      empId, nextNumber("employees"), first || target!.name, rest.join(" ") || null, userId, target!.manager_id, target!.email, locationId);
  }
  const to = loc?.name ?? "Any work location";
  await audit(user, "location.assign", "employees", empId, { employee: userId, from: before ?? "Any work location", to });
  if (userId !== user.id) notify(userId, `${user.name} set where you check in: ${to}.`, "/hrm", { email: false });
  revalidatePath("/admin/users");
  revalidatePath("/directory");
  back(`${target!.name} now checks in at: ${to}.`, true);
}
