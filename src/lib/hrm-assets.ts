import "server-only";
import { all, get } from "./db";
import { holidayDates, isWeeklyOff, userCountry } from "./holidays";
import type { SessionUser } from "./auth/session";
import { hasReports, isHr } from "./hrm";
import { inMyTeam, TEAM_SQL } from "./records";

/**
 * Assets: who may do what.
 *  - Inventory (add, edit, assign, mark returned): HR, and managers (anyone with people reporting to them).
 *    A manager assigns only to themselves or their own team; HR to anyone.
 *  - Requests: decided by the employee's own manager (anyone above them in the Organogram) or HR, never by the employee.
 *  - Damage tickets: raised by the holder; updated by their manager or HR.
 */
export const assetManager = (user: SessionUser) => isHr(user.role) || hasReports(user.id);
export const canManageFor = (user: SessionUser, ownerId: string) => isHr(user.role) || inMyTeam(user, ownerId);
export const canDecideFor = (user: SessionUser, ownerId: string) => ownerId !== user.id && canManageFor(user, ownerId);

/** Model numbers match ignoring case, spaces and dashes ("SM-A525F" = "sm a525 f"). */
export const normModel = (s: string | null | undefined) => String(s ?? "").toLowerCase().replace(/[\s\-‐‑–—]+/g, "");

/**
 * Calendar days from `day` (YYYY-MM-DD) to the end of `n` working days, skipping the country's weekly
 * days off and holidays. A USA request made on Friday with n = 2 is due on Tuesday (4 days later).
 */
export function workingDaysAhead(day: string, n: number, holidays: Set<string>, country: string | null = null) {
  let t = Date.parse(`${day}T00:00:00Z`), counted = 0, days = 0;
  while (counted < n) {
    t += 86_400_000; days++;
    const iso = new Date(t).toISOString().slice(0, 10);
    if (!isWeeklyOff(iso, country) && !holidays.has(iso)) counted++;
  }
  return days;
}

/** Holiday dates from a day on, for a person's country (their work location). */
export const holidaySet = (from: string, userId?: string | null) => holidayDates(userCountry(userId), from);

/* ---------- lists ---------- */

export type AssetRow = {
  id: string; tag: string; name: string; category: string; model_number: string; serial_number: string | null; purchase_date: string | null;
  cost: number | null; currency: string | null; condition: string; scope: string; location: string | null; status: string;
  holder_id: string | null; holder: string | null; photo_file_id: string | null; receipt: string | null; assignment_id: string | null; assigned_at: string | null;
};

const ASSET_SELECT = `SELECT a.id, a.tag, a.name, a.category, a.model_number, a.serial_number, a.purchase_date, a.cost, a.currency, a.condition, a.scope,
    l.name location, a.status, a.holder_id, u.name holder, a.photo_file_id, g.status receipt, g.id assignment_id, g.assigned_at
  FROM hr_assets a LEFT JOIN hr_locations l ON l.id = a.location_id LEFT JOIN users u ON u.id = a.holder_id
  LEFT JOIN hr_asset_assignments g ON g.id = (SELECT id FROM hr_asset_assignments WHERE asset_id = a.id AND returned_at IS NULL ORDER BY assigned_at DESC LIMIT 1)`;

/** The whole inventory (HR), or for a manager: unassigned assets plus those held by them or their team. */
export function inventoryRows(user: SessionUser, f: { q?: string; status?: string; category?: string; holder?: string }, limit = 2000): AssetRow[] {
  const where: string[] = [], p: (string | number)[] = [];
  if (!isHr(user.role)) { where.push(`(a.holder_id IS NULL OR a.holder_id = ? OR a.holder_id IN (${TEAM_SQL}))`); p.push(user.id, user.id); }
  if (f.q) {
    where.push("(a.tag LIKE ? OR a.name LIKE ? OR a.model_number LIKE ? OR a.serial_number LIKE ? OR u.name LIKE ?)");
    const like = `%${f.q}%`; p.push(like, like, like, like, like);
  }
  if (f.status) { where.push("a.status = ?"); p.push(f.status); }
  if (f.category) { where.push("a.category = ?"); p.push(f.category); }
  if (f.holder) { where.push("a.holder_id = ?"); p.push(f.holder); }
  return all<AssetRow>(`${ASSET_SELECT}${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY a.tag LIMIT ?`, ...p, limit);
}

/** Assets someone holds right now. */
export const heldBy = (userId: string) =>
  all<AssetRow>(`${ASSET_SELECT} WHERE a.holder_id = ? AND a.status = 'Assigned' ORDER BY g.assigned_at DESC`, userId);

export const assetById = (id: string) => get<AssetRow & { notes: string | null; location_id: string | null; created_at: string }>(
  `${ASSET_SELECT.replace("SELECT a.id,", "SELECT a.notes, a.location_id, a.created_at, a.id,")} WHERE a.id = ?`, id);

/** Can this person open the asset's page: HR, managers (for unassigned or their team's), and the current holder. */
export function canSeeAsset(user: SessionUser, a: { holder_id: string | null }) {
  if (a.holder_id === user.id || isHr(user.role)) return true;
  if (!hasReports(user.id)) return false;
  return !a.holder_id || inMyTeam(user, a.holder_id);
}

export type RequestRow = {
  id: string; number: string | null; owner_id: string; employee: string; category: string; item: string; priority: string; scope: string;
  status: string; due_at: string; escalated_at: string | null; est_amount: number | null; currency: string | null; created_at: string; asset_tag: string | null;
};

/** Requests the user may see: their own, their team's, or everyone's for HR. */
export function requestRows(user: SessionUser, f: { owner?: string; status?: string }, limit = 1000): RequestRow[] {
  const hr = isHr(user.role);
  const where = [hr ? "1=1" : `(r.owner_id = ? OR r.owner_id IN (${TEAM_SQL}))`];
  const p: (string | number)[] = hr ? [] : [user.id, user.id];
  if (f.owner) { where.push("r.owner_id = ?"); p.push(f.owner); }
  if (f.status) { where.push("r.status = ?"); p.push(f.status); }
  return all<RequestRow>(
    `SELECT r.id, r.number, r.owner_id, u.name employee, r.category, r.item, r.priority, r.scope, r.status, r.due_at, r.escalated_at,
            r.est_amount, r.currency, r.created_at, a.tag asset_tag
       FROM hr_asset_requests r JOIN users u ON u.id = r.owner_id LEFT JOIN hr_assets a ON a.id = r.asset_id
      WHERE ${where.join(" AND ")} ORDER BY CASE r.status WHEN 'Pending' THEN 0 WHEN 'Approved' THEN 1 ELSE 2 END, r.created_at DESC LIMIT ?`, ...p, limit);
}

export type TicketRow = {
  id: string; number: string | null; asset_id: string; tag: string; asset: string; owner_id: string; employee: string; type: string;
  severity: string; status: string; created_at: string; updated_at: string;
};

export function ticketRows(user: SessionUser, f: { status?: string; open?: boolean }, limit = 1000): TicketRow[] {
  const hr = isHr(user.role);
  const where = [hr ? "1=1" : `(t.owner_id = ? OR t.owner_id IN (${TEAM_SQL}))`];
  const p: (string | number)[] = hr ? [] : [user.id, user.id];
  if (f.status) { where.push("t.status = ?"); p.push(f.status); }
  if (f.open) where.push("t.status IN ('Open', 'In progress')");
  return all<TicketRow>(
    `SELECT t.id, t.number, t.asset_id, a.tag, a.name asset, t.owner_id, u.name employee, t.type, t.severity, t.status, t.created_at, t.updated_at
       FROM hr_asset_tickets t JOIN hr_assets a ON a.id = t.asset_id JOIN users u ON u.id = t.owner_id
      WHERE ${where.join(" AND ")} ORDER BY CASE t.status WHEN 'Open' THEN 0 WHEN 'In progress' THEN 1 ELSE 2 END, t.created_at DESC LIMIT ?`, ...p, limit);
}

/** People a user can assign assets to: everyone for HR, otherwise themselves and their team. */
export const assignablePeople = (user: SessionUser) => isHr(user.role)
  ? all<{ id: string; name: string }>("SELECT id, name FROM users WHERE active = 1 AND is_system = 0 ORDER BY name")
  : all<{ id: string; name: string }>(`SELECT id, name FROM users WHERE active = 1 AND is_system = 0 AND (id = ? OR id IN (${TEAM_SQL})) ORDER BY name`, user.id, user.id);

export const activeLocations = () => all<{ id: string; name: string }>("SELECT id, name FROM hr_locations WHERE deactivated_at IS NULL ORDER BY name");
