"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/dal";
import { confirmEdit } from "../auth/reauth";
import { audit } from "../audit";
import { all, get, newId, run, tx } from "../db";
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

  const cur = currentLocation(userId);
  if (cur.locationId === locationId) back(`No change for ${target!.name}.`, true);
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "employees", cur.empId))) back("Not saved: that password isn't right.");
  const { empId, before } = place(userId, target!, locationId);
  const to = loc?.name ?? "Any work location";
  await audit(user, "location.assign", "employees", empId, { employee: userId, from: before ?? "Any work location", to });
  if (userId !== user.id) notify(userId, `${user.name} set where you check in: ${to}.`, "/hrm", { email: false });
  revalidatePath("/admin/users");
  revalidatePath("/directory");
  back(`${target!.name} now checks in at: ${to}.`, true);
}

type Target = { name: string; email: string | null; manager_id: string | null };

/** The person's current check-in location (null = any) and their HR record id, if they have one. */
function currentLocation(userId: string) {
  const emp = get<{ id: string; location_id: string | null }>(
    "SELECT id, location_id FROM hr_employees WHERE user_id = ? AND deactivated_at IS NULL ORDER BY created_at LIMIT 1", userId);
  return { empId: emp?.id ?? null, locationId: emp?.location_id ?? null };
}

/** Save one person's check-in location. The location lives on the HR details kept for each user; they're created if missing. */
function place(userId: string, target: Target, locationId: string | null) {
  const cur = currentLocation(userId);
  const before = cur.locationId ? get<{ name: string }>("SELECT name FROM hr_locations WHERE id = ?", cur.locationId)?.name ?? null : null;
  let empId = cur.empId;
  if (empId) {
    run("UPDATE hr_employees SET location_id = ?, updated_at = datetime('now') WHERE id = ?", locationId, empId);
  } else {
    empId = newId();
    const [first, ...rest] = target.name.trim().split(/\s+/);
    run(`INSERT INTO hr_employees (id, number, first_name, last_name, user_id, manager_id, work_email, status, location_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?)`,
      empId, nextNumber("employees"), first || target.name, rest.join(" ") || null, userId, target.manager_id, target.email, locationId);
  }
  return { empId, before };
}

/**
 * HR: set the check-in location for many people at once (Set check-in locations page).
 * Scope: everyone, people with no location yet, one department, or the people ticked. One password for the lot.
 */
export async function assignLocationBulk(fd: FormData) {
  const user = await requireUser();
  const back = (m: string, ok = false): never => redirect(`/check-in-locations?${ok ? "ok" : "msg"}=${encodeURIComponent(m)}`);
  if (!isHr(user.role)) back("Only HR can set check-in locations for everyone.");
  const locationId = String(fd.get("location_id") ?? "") || null;
  const scope = String(fd.get("scope") ?? "");
  const loc = locationId ? get<{ name: string }>("SELECT name FROM hr_locations WHERE id = ? AND deactivated_at IS NULL", locationId) : null;
  if (locationId && !loc) back("That work location isn't available any more.");
  const people = all<Target & { id: string; department: string | null }>("SELECT id, name, email, manager_id, department FROM users WHERE active = 1 AND is_system = 0 ORDER BY name");
  let chosen: typeof people;
  if (scope === "all") chosen = people;
  else if (scope === "unset") chosen = people.filter((p) => currentLocation(p.id).locationId === null);
  else if (scope === "department") {
    const dep = String(fd.get("department") ?? "").trim();
    if (!dep) back("Choose a department.");
    chosen = people.filter((p) => (p.department ?? "").trim() === dep);
  } else if (scope === "selected") {
    const ids = new Set(fd.getAll("user_ids").map(String));
    chosen = people.filter((p) => ids.has(p.id));
  } else return back("Choose who to apply it to.");
  const changing = chosen.filter((p) => currentLocation(p.id).locationId !== locationId);
  const to = loc?.name ?? "Any work location";
  if (!chosen.length) back("Nobody matched. Tick some people or choose another option.");
  if (!changing.length) back(`No change: ${chosen.length === 1 ? "they" : `all ${chosen.length}`} already check in at ${to}.`, true);
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "employees", null))) back("Not saved: that password isn't right.");
  const moved: string[] = [];
  tx(() => { for (const p of changing) { place(p.id, p, locationId); moved.push(p.name); } });
  await audit(user, "location.assign_bulk", "employees", null, { to, scope, count: moved.length, people: moved.slice(0, 200).join(", ") });
  for (const p of changing) if (p.id !== user.id) notify(p.id, `${user.name} set where you check in: ${to}.`, "/hrm", { email: false });
  revalidatePath("/check-in-locations");
  revalidatePath("/admin/users");
  revalidatePath("/directory");
  back(`${moved.length} ${moved.length === 1 ? "person now checks" : "people now check"} in at: ${to}.`, true);
}
