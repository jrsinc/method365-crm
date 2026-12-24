"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/dal";
import type { SessionUser } from "../auth/session";
import { audit } from "../audit";
import { get, newId, now, run, tx } from "../db";
import { alertManagers, hrNow, isHr } from "../hrm";
import {
  ASSET_CATEGORIES, ASSET_CONDITIONS, ASSET_PRIORITIES, ASSET_SCOPES, HRM, TICKET_SEVERITIES, TICKET_TYPES,
} from "../hrm-config";
import { userCountry } from "../holidays";
import { assetManager, canDecideFor, canManageFor, canSeeAsset, holidaySet, normModel, workingDaysAhead } from "../hrm-assets";
import { readUpload, saveFile } from "../hr-files";
import { notify } from "../notify";
import { moduleLevel } from "../roles";
import { nextNumber } from "../settings";

const go = (path: string, msg: string, ok = false): never => redirect(`${path}${path.includes("?") ? "&" : "?"}${ok ? "ok" : "msg"}=${encodeURIComponent(msg)}`);
const s = (fd: FormData, k: string, max = 500) => String(fd.get(k) ?? "").trim().slice(0, max);
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const guard = (u: SessionUser) => { if (moduleLevel(u.role, "assets") === "none") go("/hrm", "Assets aren't part of your access role."); };
const num = (v: string) => (v === "" ? null : Number(v.replace(/[, ]/g, "")));
const locationOk = (id: string) => !id || !!get("SELECT 1 FROM hr_locations WHERE id = ? AND deactivated_at IS NULL", id);
const currencyOk = (c: string) => !!get("SELECT 1 FROM currencies WHERE code = ?", c);

type Asset = { id: string; tag: string; name: string; model_number: string; serial_number: string | null; status: string; holder_id: string | null; condition: string };
const asset = (id: string) => get<Asset>("SELECT id, tag, name, model_number, serial_number, status, holder_id, condition FROM hr_assets WHERE id = ?", id);
const label = (a: { tag: string; name: string }) => `${a.tag} ${a.name}`;

/* ================= inventory ================= */

/** Add an asset, or edit one (id given). HR and managers. */
export async function saveAsset(id: string | null, fd: FormData) {
  const user = await requireUser();
  guard(user);
  const back = id ? `/assets/${id}/edit` : "/assets/new";
  if (!assetManager(user)) go("/assets", "Only managers and HR keep the asset inventory.");
  const before = id ? asset(id) : undefined;
  if (id && (!before || !canSeeAsset(user, before))) go("/assets?view=inventory", "Asset not found.");
  const name = s(fd, "name", 120), category = s(fd, "category", 40), model = s(fd, "model_number", 80), serial = s(fd, "serial_number", 80) || null;
  let tag = s(fd, "tag", 40).toUpperCase();
  const purchase = s(fd, "purchase_date", 10), cost = num(s(fd, "cost", 20)), currency = s(fd, "currency", 3).toUpperCase();
  const condition = s(fd, "condition", 20), scope = s(fd, "scope", 20), location = s(fd, "location_id", 64), notes = s(fd, "notes", 2000) || null;
  const status = s(fd, "status", 20);
  if (name.length < 2) go(back, "Enter the asset's name, e.g. Dell Latitude 5440.");
  if (!ASSET_CATEGORIES.includes(category)) go(back, "Choose a category.");
  if (!model) go(back, "Enter the model number. It's needed to check the asset when it's received.");
  if (purchase && !isDate(purchase)) go(back, "Enter a valid purchase date.");
  if (purchase && purchase > hrNow().day) go(back, "The purchase date can't be in the future.");
  if (cost != null && (!Number.isFinite(cost) || cost < 0 || cost > 1e9)) go(back, "Enter a valid cost.");
  if (cost != null && !currencyOk(currency)) go(back, "Choose the currency of the cost.");
  if (!ASSET_CONDITIONS.includes(condition)) go(back, "Choose the condition.");
  if (!ASSET_SCOPES.includes(scope)) go(back, "Choose personal or team asset.");
  if (!locationOk(location)) go(back, "Choose a location, or \"Not fixed to a site\".");
  if (tag && !/^[A-Z0-9][A-Z0-9\-_/.]{1,39}$/.test(tag)) go(back, "The asset tag can use letters, numbers and - _ / . only.");
  if (tag && get("SELECT 1 FROM hr_assets WHERE tag = ? AND id <> ?", tag, id ?? "")) go(back, `Another asset already has the tag ${tag}.`);
  // Status: an assigned asset stays assigned (mark it returned first); otherwise available, in repair or retired.
  let newStatus = before?.status ?? "Available";
  if (before?.status !== "Assigned" && status) {
    if (!["Available", "In repair", "Retired"].includes(status)) go(back, "Choose a status.");
    newStatus = status;
  }
  const { upload, error } = await readUpload(fd.get("photo"));
  if (error) go(back, error);
  if (upload && !upload.mime.startsWith("image/")) go(back, "The asset photo must be a picture (JPG, PNG or WebP).");
  const assetId = id ?? newId();
  tx(() => {
    if (!tag) tag = before?.tag ?? nextNumber("assets") ?? assetId.slice(0, 8).toUpperCase();
    const photo = upload ? saveFile(null, "asset", upload, user.id) : null;
    if (before) {
      run(`UPDATE hr_assets SET tag = ?, name = ?, category = ?, model_number = ?, serial_number = ?, purchase_date = ?, cost = ?, currency = ?, condition = ?,
             scope = ?, location_id = ?, status = ?, notes = ?, photo_file_id = COALESCE(?, photo_file_id), updated_at = datetime('now') WHERE id = ?`,
      tag, name, category, model, serial, purchase || null, cost, cost != null ? currency : null, condition, scope, location || null, newStatus, notes, photo, assetId);
    } else {
      run(`INSERT INTO hr_assets (id, tag, name, category, model_number, serial_number, purchase_date, cost, currency, condition, scope, location_id, status, notes, photo_file_id, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      assetId, tag, name, category, model, serial, purchase || null, cost, cost != null ? currency : null, condition, scope, location || null, newStatus, notes, photo, user.id);
    }
  });
  await audit(user, before ? "asset.update" : "asset.create", "asset", assetId, { tag, name, category, model, status: newStatus, condition });
  revalidatePath("/assets");
  go(`/assets/${assetId}`, before ? "Asset saved." : `Asset ${tag} added.`, true);
}

/** Give an available asset to someone (from a request, or directly). The person confirms receipt later. */
function doAssign(user: SessionUser, a: Asset, to: string, requestId: string | null) {
  const assignment = newId();
  run("INSERT INTO hr_asset_assignments (id, asset_id, user_id, request_id, assigned_by) VALUES (?, ?, ?, ?, ?)", assignment, a.id, to, requestId, user.id);
  run("UPDATE hr_assets SET status = 'Assigned', holder_id = ?, updated_at = datetime('now') WHERE id = ?", to, a.id);
  return assignment;
}

function checkAssignable(user: SessionUser, a: Asset | undefined, to: string, back: string) {
  if (!a) go(back, "Choose an asset.");
  if (a!.status !== "Available") go(back, `${a!.tag} isn't available (it's ${a!.status.toLowerCase()}).`);
  if (!get("SELECT 1 FROM users WHERE id = ? AND active = 1 AND is_system = 0", to)) go(back, "Choose who gets it.");
  if (to !== user.id && !canManageFor(user, to)) go(back, "You can assign assets only to yourself or people in your team.");
}

export async function assignAsset(id: string, fd: FormData) {
  const user = await requireUser();
  guard(user);
  const back = `/assets/${id}`;
  if (!assetManager(user)) go(back, "Only managers and HR assign assets.");
  const a = asset(id), to = s(fd, "user_id", 64);
  if (!a || !canSeeAsset(user, a)) go("/assets?view=inventory", "Asset not found.");
  checkAssignable(user, a, to, back);
  tx(() => doAssign(user, a!, to, null));
  const name = get<{ name: string }>("SELECT name FROM users WHERE id = ?", to)!.name;
  await audit(user, "asset.assign", "asset", id, { tag: a!.tag, employee: to, name });
  if (to !== user.id) notify(to, `${user.name} assigned ${label(a!)} to you. When it arrives, confirm receipt with the model number and a photo.`, back, { heading: "Asset assigned to you" });
  revalidatePath("/", "layout");
  go(back, `${a!.tag} assigned to ${name}.`, true);
}

/** Take an asset back. A damaged return goes to "In repair"; otherwise it's available again. */
export async function returnAsset(id: string, fd: FormData) {
  const user = await requireUser();
  guard(user);
  const back = `/assets/${id}`;
  const a = asset(id);
  if (!a || a.status !== "Assigned" || !a.holder_id) go(back, "This asset isn't assigned to anyone.");
  if (!(isHr(user.role) || (assetManager(user) && canManageFor(user, a!.holder_id!)))) go(back, "Only their manager or HR can mark an asset as returned.");
  const condition = s(fd, "condition", 20), note = s(fd, "note", 1000) || null;
  if (!ASSET_CONDITIONS.includes(condition)) go(back, "Choose the condition it came back in.");
  const status = condition === "Damaged" ? "In repair" : "Available";
  tx(() => {
    run(`UPDATE hr_asset_assignments SET status = 'Returned', returned_at = ?, return_condition = ?, return_note = ?, returned_by = ?
          WHERE asset_id = ? AND returned_at IS NULL`, now(), condition, note, user.id, id);
    run("UPDATE hr_assets SET status = ?, holder_id = NULL, condition = ?, updated_at = datetime('now') WHERE id = ?", status, condition, id);
  });
  await audit(user, "asset.return", "asset", id, { tag: a!.tag, employee: a!.holder_id, condition, status });
  if (a!.holder_id !== user.id) notify(a!.holder_id!, `${label(a!)} was marked as returned (${condition.toLowerCase()})`, back, { heading: "Asset returned", email: false });
  revalidatePath("/", "layout");
  go(back, `Returned. ${a!.tag} is now ${status.toLowerCase()}.`, true);
}

/** The holder confirms an asset arrived: the model number printed on it and a photo. A different model number is flagged. */
export async function confirmReceipt(id: string, fd: FormData) {
  const user = await requireUser();
  guard(user);
  const back = `/assets/${id}`;
  const a = asset(id);
  if (!a || a.holder_id !== user.id || a.status !== "Assigned") go("/assets", "Only the person holding an asset can confirm receipt.");
  const g = get<{ id: string; status: string; assigned_by: string | null }>(
    "SELECT id, status, assigned_by FROM hr_asset_assignments WHERE asset_id = ? AND returned_at IS NULL ORDER BY assigned_at DESC LIMIT 1", id);
  if (!g || g.status === "Received") go(back, "Receipt is already confirmed.");
  const model = s(fd, "model", 80), serial = s(fd, "serial", 80) || null, condition = s(fd, "condition", 20), note = s(fd, "note", 1000) || null;
  if (!model) go(back, "Type the model number printed on the asset.");
  if (!ASSET_CONDITIONS.includes(condition)) go(back, "Choose the condition it arrived in.");
  const { upload, error } = await readUpload(fd.get("photo"));
  if (error) go(back, error);
  if (!upload) go(back, "Add a photo of the asset.");
  if (!upload!.mime.startsWith("image/")) go(back, "The photo must be a picture (JPG, PNG or WebP).");
  const match = normModel(model) === normModel(a!.model_number);
  const status = match ? "Received" : "Mismatch";
  tx(() => {
    const photo = saveFile(user.id, "asset-receipt", upload!, user.id);
    run(`UPDATE hr_asset_assignments SET status = ?, received_at = ?, received_model = ?, received_serial = ?, received_condition = ?, received_note = ?, received_photo_id = ?
          WHERE id = ?`, status, now(), model, serial, condition, note, photo, g!.id);
    if (match) run("UPDATE hr_assets SET condition = ?, serial_number = COALESCE(serial_number, ?), updated_at = datetime('now') WHERE id = ?", condition, serial, id);
  });
  await audit(user, match ? "asset.received" : "asset.mismatch", "asset", id, { tag: a!.tag, typed_model: model, recorded_model: a!.model_number, condition });
  if (match) {
    alertManagers(user.id, `${user.name} confirmed receiving ${label(a!)} (${condition.toLowerCase()})`, back, "Asset received", undefined, false);
  } else {
    const title = `Model mismatch: ${user.name} typed "${model}" for ${label(a!)}, but the record says "${a!.model_number}"`;
    alertManagers(user.id, title, back, "Asset model mismatch");
    if (g!.assigned_by && g!.assigned_by !== user.id) notify(g!.assigned_by, title, back, { heading: "Asset model mismatch" });
  }
  revalidatePath("/", "layout");
  if (match) go(back, "Thanks, receipt confirmed.", true);
  // Don't reveal the recorded model number: the employee must read it off the asset.
  go(back, "The model number you typed doesn't match our record. Your manager has been told. Check the label on the asset and confirm again if it was a typo.");
}

/* ================= requests ================= */

export async function createAssetRequest(fd: FormData) {
  const user = await requireUser();
  guard(user);
  const back = "/asset-requests/new";
  const category = s(fd, "category", 40), item = s(fd, "item", 150), reason = s(fd, "reason", 2000), priority = s(fd, "priority", 20);
  const scope = s(fd, "scope", 20), location = s(fd, "location_id", 64), sourcing = s(fd, "sourcing", 500);
  const amount = num(s(fd, "est_amount", 20)), currency = s(fd, "currency", 3).toUpperCase();
  if (!ASSET_CATEGORIES.includes(category)) go(back, "Choose a category.");
  if (item.length < 2) go(back, "Say what you need, e.g. 24-inch monitor.");
  if (reason.length < 5) go(back, "Give a reason for the request.");
  if (!ASSET_PRIORITIES.includes(priority)) go(back, "Choose a priority.");
  if (!ASSET_SCOPES.includes(scope)) go(back, "Choose personal or team asset.");
  if (!locationOk(location)) go(back, "Choose a location, or \"Not fixed to a site\".");
  if (sourcing.length < 3) go(back, "Suggest where to buy it: a vendor, store or link.");
  if (amount != null && (!Number.isFinite(amount) || amount <= 0 || amount > 1e9)) go(back, "Enter the estimated amount, more than 0.");
  if (amount != null && !currencyOk(currency)) go(back, "Choose a currency.");
  const id = newId();
  const { day } = hrNow();
  const days = workingDaysAhead(day, HRM.assetApprovalDays, holidaySet(day, user.id), userCountry(user.id));
  let number: string | null = null;
  tx(() => {
    number = nextNumber("asset-requests");
    run(`INSERT INTO hr_asset_requests (id, number, owner_id, category, item, reason, priority, scope, location_id, sourcing, est_amount, currency, due_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))`,
    id, number, user.id, category, item, reason, priority, scope, location || null, sourcing, amount, amount != null ? currency : null, `+${days} days`);
  });
  await audit(user, "asset_request.submit", "asset-request", id, { number, category, item, priority, scope });
  alertManagers(user.id, `${user.name} requested ${item} (${category.toLowerCase()}, ${priority.toLowerCase()} priority)`, `/asset-requests/${id}`, "Asset request to approve",
    `Please decide within ${HRM.assetApprovalDays} working days.`);
  revalidatePath("/", "layout");
  go(`/asset-requests/${id}`, `Request ${number ?? ""} sent to your manager.`, true);
}

type Req = { id: string; number: string | null; owner_id: string; item: string; status: string };
const request = (id: string) => get<Req>("SELECT id, number, owner_id, item, status FROM hr_asset_requests WHERE id = ?", id);

export async function withdrawAssetRequest(id: string) {
  const user = await requireUser();
  const r = request(id);
  if (!r || r.owner_id !== user.id) go("/asset-requests", "Only the person who made the request can withdraw it.");
  if (r!.status !== "Pending") go(`/asset-requests/${id}`, "Only a request still waiting for a decision can be withdrawn.");
  run("UPDATE hr_asset_requests SET status = 'Withdrawn', updated_at = datetime('now') WHERE id = ?", id);
  await audit(user, "asset_request.withdraw", "asset-request", id, { number: r!.number });
  revalidatePath("/", "layout");
  go(`/asset-requests/${id}`, "Request withdrawn.", true);
}

/** Their manager or HR approves (optionally assigning an available asset straight away) or rejects with a reason. */
export async function decideAssetRequest(id: string, decision: "Approved" | "Rejected", fd: FormData) {
  const user = await requireUser();
  guard(user);
  const back = `/asset-requests/${id}`;
  const r = request(id);
  if (!r) go("/asset-requests", "Request not found.");
  if (!canDecideFor(user, r!.owner_id)) go(back, r!.owner_id === user.id ? "You can't approve your own request. Your manager or HR does." : "Only their manager or HR can decide this request.");
  if (r!.status !== "Pending") go(back, `This request is already ${r!.status.toLowerCase()}.`);
  const note = s(fd, "note", 1000), assetId = decision === "Approved" ? s(fd, "asset_id", 64) : "";
  if (decision === "Rejected" && note.length < 3) go(back, "Give a reason for rejecting it.");
  const a = assetId ? asset(assetId) : undefined;
  if (assetId) checkAssignable(user, a, r!.owner_id, back);
  const status = decision === "Rejected" ? "Rejected" : a ? "Fulfilled" : "Approved";
  tx(() => {
    if (a) doAssign(user, a, r!.owner_id, id);
    run("UPDATE hr_asset_requests SET status = ?, decided_by = ?, decided_at = ?, decision_note = ?, asset_id = ?, updated_at = datetime('now') WHERE id = ?",
      status, user.id, now(), note || null, a?.id ?? null, id);
  });
  await audit(user, `asset_request.${decision.toLowerCase()}`, "asset-request", id, { number: r!.number, employee: r!.owner_id, note: note || null, asset: a?.tag ?? null });
  if (a) await audit(user, "asset.assign", "asset", a.id, { tag: a.tag, employee: r!.owner_id, request: r!.number });
  const what = decision === "Rejected" ? `rejected your request for ${r!.item}: ${note}`
    : a ? `approved your request for ${r!.item} and assigned ${label(a)}. When it arrives, confirm receipt with the model number and a photo.`
      : `approved your request for ${r!.item}. The asset will be assigned to you when it's ready.`;
  notify(r!.owner_id, `${user.name} ${what}`, a ? `/assets/${a.id}` : back, { heading: `Asset request ${decision.toLowerCase()}` });
  revalidatePath("/", "layout");
  go(back, status === "Fulfilled" ? `Approved, and ${a!.tag} assigned.` : `Request ${decision.toLowerCase()}.`, true);
}

/** For an approved request: assign an asset later, once it's bought or free. */
export async function fulfilAssetRequest(id: string, fd: FormData) {
  const user = await requireUser();
  guard(user);
  const back = `/asset-requests/${id}`;
  const r = request(id);
  if (!r || !canDecideFor(user, r.owner_id)) go("/asset-requests", "Only their manager or HR can assign this.");
  if (r!.status !== "Approved") go(back, "Only an approved request waiting for an asset can be fulfilled.");
  const a = asset(s(fd, "asset_id", 64));
  checkAssignable(user, a, r!.owner_id, back);
  tx(() => {
    doAssign(user, a!, r!.owner_id, id);
    run("UPDATE hr_asset_requests SET status = 'Fulfilled', asset_id = ?, updated_at = datetime('now') WHERE id = ?", a!.id, id);
  });
  await audit(user, "asset.assign", "asset", a!.id, { tag: a!.tag, employee: r!.owner_id, request: r!.number });
  notify(r!.owner_id, `${user.name} assigned ${label(a!)} for your request. When it arrives, confirm receipt with the model number and a photo.`, `/assets/${a!.id}`, { heading: "Asset assigned to you" });
  revalidatePath("/", "layout");
  go(back, `${a!.tag} assigned.`, true);
}

/* ================= damage tickets ================= */

export async function createTicket(fd: FormData) {
  const user = await requireUser();
  guard(user);
  const assetId = s(fd, "asset_id", 64);
  const back = `/asset-tickets/new?asset=${encodeURIComponent(assetId)}`;
  const a = asset(assetId);
  if (!a || a.holder_id !== user.id || a.status !== "Assigned") go("/assets", "You can report a problem only for an asset you hold.");
  const type = s(fd, "type", 40), severity = s(fd, "severity", 20), description = s(fd, "description", 2000);
  if (!TICKET_TYPES.includes(type)) go(back, "Choose what's wrong.");
  if (!TICKET_SEVERITIES.includes(severity)) go(back, "Choose the severity.");
  if (description.length < 5) go(back, "Describe what happened.");
  const { upload, error } = await readUpload(fd.get("photo"));
  if (error) go(back, error);
  const id = newId();
  let number: string | null = null;
  tx(() => {
    number = nextNumber("asset-tickets");
    const photo = upload ? saveFile(user.id, "asset-ticket", upload, user.id) : null;
    run("INSERT INTO hr_asset_tickets (id, number, asset_id, owner_id, type, severity, description, photo_file_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      id, number, assetId, user.id, type, severity, description, photo);
    run("UPDATE hr_assets SET condition = 'Damaged', updated_at = datetime('now') WHERE id = ?", assetId);
  });
  await audit(user, "asset_ticket.raise", "asset-ticket", id, { number, tag: a!.tag, type, severity });
  alertManagers(user.id, `${user.name} reported ${type.toLowerCase()} on ${label(a!)} (${severity.toLowerCase()} severity)`, `/asset-tickets/${id}`, "Asset damage ticket", description, severity !== "Low");
  revalidatePath("/", "layout");
  go(`/asset-tickets/${id}`, `Ticket ${number ?? ""} raised. Your manager has been told.`, true);
}

/** Their manager or HR moves the ticket along; resolving needs a note, and they can set the asset's condition. */
export async function updateTicket(id: string, fd: FormData) {
  const user = await requireUser();
  guard(user);
  const back = `/asset-tickets/${id}`;
  const t = get<{ id: string; number: string | null; owner_id: string; asset_id: string; status: string }>("SELECT id, number, owner_id, asset_id, status FROM hr_asset_tickets WHERE id = ?", id);
  if (!t) go("/asset-tickets", "Ticket not found.");
  if (!(isHr(user.role) || canDecideFor(user, t!.owner_id))) go(back, "Only their manager or HR can update this ticket.");
  const status = s(fd, "status", 20), note = s(fd, "resolution", 2000), condition = s(fd, "condition", 20);
  if (!["Open", "In progress", "Resolved", "Closed"].includes(status)) go(back, "Choose a status.");
  if (status === "Resolved" && note.length < 3) go(back, "Write a resolution note to resolve the ticket.");
  if (condition && !ASSET_CONDITIONS.includes(condition)) go(back, "Choose a valid condition.");
  const a = asset(t!.asset_id)!;
  tx(() => {
    run("UPDATE hr_asset_tickets SET status = ?, resolution = COALESCE(?, resolution), updated_by = ?, updated_at = datetime('now') WHERE id = ?", status, note || null, user.id, id);
    if (condition) run("UPDATE hr_assets SET condition = ?, updated_at = datetime('now') WHERE id = ?", condition, t!.asset_id);
  });
  await audit(user, "asset_ticket.update", "asset-ticket", id, { number: t!.number, from: t!.status, to: status, note: note || null, condition: condition || null });
  if (t!.owner_id !== user.id) notify(t!.owner_id, `${user.name} updated your ticket ${t!.number ?? ""} for ${label(a)}: ${status}${note ? `. ${note}` : ""}`, back,
    { heading: "Asset ticket updated", email: status === "Resolved" || status === "Closed" });
  revalidatePath("/", "layout");
  go(back, "Ticket updated.", true);
}
