"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/dal";
import type { SessionUser } from "../auth/session";
import { confirmEdit } from "../auth/reauth";
import { audit } from "../audit";
import { all, get, newId, now, run, tx } from "../db";
import { EXPENSE_CATEGORIES, HR_DOC_SELF, HR_DOC_TYPES } from "../config";
import { alertManagers, hrNow, isHr } from "../hrm";
import { PAYMENT_METHODS } from "../hrm-config";
import { canDecide, readUpload, saveFile } from "../hr-files";
import { notify } from "../notify";
import { canEdit, getRecord, inMyTeam } from "../records";
import { RESOURCES } from "../resources";
import { moduleLevel } from "../roles";
import { nextNumber } from "../settings";

const go = (path: string, msg: string, ok = false): never => redirect(`${path}${path.includes("?") ? "&" : "?"}${ok ? "ok" : "msg"}=${encodeURIComponent(msg)}`);
const blocked = (u: SessionUser, m: string) => moduleLevel(u.role, m) === "none";
const s = (fd: FormData, k: string, max = 500) => String(fd.get(k) ?? "").trim().slice(0, max);
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));

/* ================= timesheets ================= */

export type TimesheetRow = { project_id: string; project: string; task: string; hours: number; receiving: number | null; outgoing: number | null };

/** Submit (or resubmit) the day's timesheet. An approved timesheet is locked. */
export async function saveTimesheet(fd: FormData) {
  const user = await requireUser();
  if (blocked(user, "timesheets")) go("/timesheets", "Timesheets aren't part of your access role.");
  const date = s(fd, "date", 10);
  const back = `/timesheets/edit?date=${encodeURIComponent(date)}`;
  if (!isDate(date)) go("/timesheets", "Pick a valid date.");
  if (date > hrNow().day) go(back, "You can't submit a timesheet for a future day.");
  let raw: Record<string, unknown>[] = [];
  try { raw = JSON.parse(String(fd.get("rows") ?? "[]")); } catch { /* empty */ }
  const count = (v: unknown) => (v == null || v === "" ? null : Number(v));
  const rows: TimesheetRow[] = (Array.isArray(raw) ? raw : []).map((r) => ({
    project_id: String(r.project_id ?? "").slice(0, 64), project: "", task: String(r.task ?? "").trim().slice(0, 300), hours: Number(r.hours),
    receiving: count(r.receiving), outgoing: count(r.outgoing),
  })).filter((r) => r.project_id || r.task || r.hours || r.receiving || r.outgoing);
  if (!rows.length) go(back, "Add at least one row: project and hours.");
  // Projects already on this day's timesheet stay allowed even if closed since; new rows need an active project.
  const prev = get<{ id: string }>("SELECT id FROM hr_timesheets WHERE owner_id = ? AND date = ?", user.id, date);
  const kept = new Set(prev ? all<{ project_id: string }>("SELECT project_id FROM hr_timesheet_rows WHERE timesheet_id = ? AND project_id IS NOT NULL", prev.id).map((r) => r.project_id) : []);
  for (const [i, r] of rows.entries()) {
    if (!r.project_id) go(back, `Row ${i + 1}: choose the project.`);
    const p = get<{ name: string; status: string }>("SELECT name, status FROM hr_projects WHERE id = ? AND deactivated_at IS NULL", r.project_id);
    if (!p || (p.status !== "Active" && !kept.has(r.project_id))) go(back, `Row ${i + 1}: that project is closed or no longer exists. Choose another.`);
    r.project = p!.name;
    if (!Number.isFinite(r.hours) || r.hours <= 0 || r.hours > 24) go(back, `Row ${i + 1}: hours must be more than 0 and at most 24.`);
    r.hours = Math.round(r.hours * 100) / 100;
    for (const k of ["receiving", "outgoing"] as const) {
      const v = r[k];
      if (v != null && (!Number.isInteger(v) || v < 0 || v > 100000)) go(back, `Row ${i + 1}: no. of ${k} must be a whole number, 0 or more.`);
    }
  }
  const total = Math.round(rows.reduce((t, r) => t + r.hours, 0) * 100) / 100;
  if (total > 24) go(back, `That's ${total} hours in one day. The most is 24.`);
  const notes = s(fd, "notes", 2000) || null;
  const existing = get<{ id: string; status: string }>("SELECT id, status FROM hr_timesheets WHERE owner_id = ? AND date = ?", user.id, date);
  if (existing?.status === "Approved") go(`/timesheets/${existing.id}`, "This timesheet is approved, so it's locked.");
  const id = existing?.id ?? newId();
  tx(() => {
    if (existing) {
      run("UPDATE hr_timesheets SET notes = ?, total_hours = ?, status = 'Submitted', comment = NULL, decided_by = NULL, decided_at = NULL, updated_at = datetime('now') WHERE id = ?", notes, total, id);
      run("DELETE FROM hr_timesheet_rows WHERE timesheet_id = ?", id);
    } else {
      run("INSERT INTO hr_timesheets (id, owner_id, date, notes, total_hours) VALUES (?, ?, ?, ?, ?)", id, user.id, date, notes, total);
    }
    for (const r of rows) run("INSERT INTO hr_timesheet_rows (timesheet_id, project_id, project, task, hours, receiving, outgoing) VALUES (?, ?, ?, ?, ?, ?, ?)",
      id, r.project_id, r.project, r.task || null, r.hours, r.receiving, r.outgoing);
  });
  await audit(user, existing ? "timesheet.resubmit" : "timesheet.submit", "timesheet", id, { date, hours: total, rows: rows.length });
  alertManagers(user.id, `${user.name} submitted a timesheet for ${date} (${total} h)`, `/timesheets/${id}`, "Timesheet to review", undefined, false);
  revalidatePath("/", "layout");
  go(`/timesheets/${id}`, existing ? "Timesheet resubmitted." : "Timesheet submitted.", true);
}

/** Manager / HR: approve or reject a timesheet with a comment (needed to reject). */
export async function decideTimesheet(id: string, decision: "Approved" | "Rejected", fd: FormData) {
  const user = await requireUser();
  const back = `/timesheets/${id}`;
  const t = get<{ owner_id: string; date: string; status: string; total_hours: number }>("SELECT owner_id, date, status, total_hours FROM hr_timesheets WHERE id = ?", id);
  if (!t || !canDecide(user, t.owner_id)) go("/timesheets", "Only their manager or HR can approve or reject this timesheet.");
  if (t!.status !== "Submitted") go(back, `This timesheet is already ${t!.status.toLowerCase()}.`);
  const comment = s(fd, "comment", 1000);
  if (decision === "Rejected" && comment.length < 3) go(back, "Give a reason for rejecting it.");
  run("UPDATE hr_timesheets SET status = ?, comment = ?, decided_by = ?, decided_at = ?, updated_at = datetime('now') WHERE id = ?", decision, comment || null, user.id, now(), id);
  await audit(user, `timesheet.${decision.toLowerCase()}`, "timesheet", id, { date: t!.date, employee: t!.owner_id, comment: comment || null });
  notify(t!.owner_id, `${user.name} ${decision.toLowerCase()} your timesheet for ${t!.date}${comment ? `: ${comment}` : ""}`, back, { heading: `Timesheet ${decision.toLowerCase()}`, email: decision === "Rejected" });
  revalidatePath("/", "layout");
  go(back, `Timesheet ${decision.toLowerCase()}.`, true);
}

/* ================= documents ================= */

/** Upload an HR document. Managers / HR for their people (any type); employees only their own cover letter and ID proof. */
export async function uploadDocument(fd: FormData) {
  const user = await requireUser();
  const back = "/hr-documents";
  if (blocked(user, "hr-documents")) go(back, "HR documents aren't part of your access role.");
  const owner = s(fd, "owner_id", 64) || user.id;
  const type = s(fd, "doc_type", 40);
  if (!HR_DOC_TYPES.includes(type)) go(back, "Choose a document type.");
  const forSelf = owner === user.id;
  const manager = isHr(user.role) || (!forSelf && inMyTeam(user, owner));
  if (!forSelf && !manager) go(back, "You can upload documents only for yourself or people in your team.");
  if (forSelf && !isHr(user.role) && !HR_DOC_SELF.includes(type)) go(back, `You can upload your own ${HR_DOC_SELF.join(" and ").toLowerCase()}. Other documents come from your manager or HR.`);
  if (!get("SELECT 1 FROM users WHERE id = ? AND is_system = 0", owner)) go(back, "Unknown employee.");
  const { upload, error } = await readUpload(fd.get("file"));
  if (error) go(back, error);
  if (!upload) go(back, "Choose a file to upload.");
  const title = s(fd, "title", 150) || type;
  const id = newId();
  tx(() => {
    const fileId = saveFile(owner, "document", upload!, user.id);
    run("INSERT INTO hr_documents (id, owner_id, doc_type, title, notes, file_id, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?)", id, owner, type, title, s(fd, "notes", 1000) || null, fileId, user.id);
  });
  await audit(user, "document.upload", "hr-document", id, { type, title, employee: owner, size: upload!.size });
  if (forSelf) alertManagers(user.id, `${user.name} uploaded their ${type.toLowerCase()}`, "/hr-documents", "New document", undefined, false);
  else notify(owner, `${user.name} added a document for you: ${title}`, "/hr-documents", { heading: "New HR document" });
  revalidatePath("/hr-documents");
  go(back, `${title} uploaded.`, true);
}

/** Remove a document (HR, or the manager / employee who uploaded it). Needs the password; recorded in the audit trail. */
export async function deleteDocument(id: string, fd: FormData) {
  const user = await requireUser();
  const back = "/hr-documents";
  const d = get<{ owner_id: string; uploaded_by: string | null; title: string; doc_type: string }>("SELECT owner_id, uploaded_by, title, doc_type FROM hr_documents WHERE id = ? AND deactivated_at IS NULL", id);
  if (!d) go(back, "Document not found.");
  if (!(isHr(user.role) || d!.uploaded_by === user.id)) go(back, "Only HR or the person who uploaded it can remove a document.");
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "hr-document", id))) go(back, "Not removed: that password isn't right.");
  run("UPDATE hr_documents SET deactivated_at = datetime('now') WHERE id = ?", id);
  await audit(user, "document.delete", "hr-document", id, { title: d!.title, type: d!.doc_type, employee: d!.owner_id });
  revalidatePath("/hr-documents");
  go(back, `${d!.title} removed.`, true);
}

/* ================= payslip PDF ================= */

export async function uploadPayslipPdf(id: string, fd: FormData) {
  const user = await requireUser();
  const back = `/payslips/${id}`;
  const row = getRecord(RESOURCES.payslips, user, id);
  if (!row || !canEdit(RESOURCES.payslips, user, row)) go("/payslips", "Only a Super Admin can attach the payslip.");
  const { upload, error } = await readUpload(fd.get("file"), "pdf");
  // The record page colours its message by wording, so failures start with "Not attached".
  if (error) go(back, `Not attached: ${error}`);
  if (!upload) go(back, "Not attached: choose the payslip PDF.");
  const fileId = saveFile(String(row!.owner_id), "payslip", upload!, user.id);
  run("UPDATE hr_payslips SET file_id = ?, updated_at = datetime('now') WHERE id = ?", fileId, id);
  await audit(user, "payslip.pdf", "payslips", id, { size: upload!.size });
  if (row!.owner_id !== user.id) notify(String(row!.owner_id), `Your payslip PDF for ${String(row!.month)} is ready`, back, { heading: "Payslip PDF", email: false });
  revalidatePath(back);
  go(back, "Payslip PDF attached.");
}

/* ================= expenses ================= */

export async function createExpense(fd: FormData) {
  const user = await requireUser();
  const back = "/expenses/new";
  if (blocked(user, "expenses")) go("/expenses", "Expenses aren't part of your access role.");
  const date = s(fd, "date", 10), category = s(fd, "category", 40), currency = s(fd, "currency", 3).toUpperCase();
  const amount = Number(s(fd, "amount", 20).replace(/[, ]/g, ""));
  const description = s(fd, "description", 2000), merchant = s(fd, "merchant", 150) || null;
  const noReceipt = fd.get("receipt_mode") === "none";
  const reason = s(fd, "no_receipt_reason", 500);
  if (!isDate(date)) go(back, "Enter the date of the expense.");
  if (date > hrNow().day) go(back, "The date can't be in the future.");
  if (!EXPENSE_CATEGORIES.includes(category)) go(back, "Choose a category.");
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) go(back, "Enter an amount more than 0.");
  if (!get("SELECT 1 FROM currencies WHERE code = ?", currency)) go(back, "Choose a currency.");
  if (description.length < 3) go(back, "Describe the expense.");
  const { upload, error } = await readUpload(fd.get("receipt"));
  if (error) go(back, error);
  if (noReceipt && reason.length < 5) go(back, "Say why there's no receipt.");
  if (!noReceipt && !upload) go(back, "Attach the receipt (photo or PDF), or choose \"No receipt\" and give a reason.");
  const id = newId();
  let number: string | null = null;
  tx(() => {
    number = nextNumber("expenses");
    const fileId = upload && !noReceipt ? saveFile(user.id, "receipt", upload, user.id) : null;
    run(`INSERT INTO hr_expenses (id, number, owner_id, date, category, amount, currency, merchant, description, receipt_file_id, no_receipt, no_receipt_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, number, user.id, date, category, Math.round(amount * 100) / 100, currency, merchant, description, fileId, noReceipt ? 1 : 0, noReceipt ? reason : null);
  });
  await audit(user, "expense.submit", "expense", id, { number, amount, currency, category, no_receipt: noReceipt });
  alertManagers(user.id, `${user.name} claimed ${currency} ${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} for ${category.toLowerCase()}${noReceipt ? " (no receipt)" : ""}`,
    `/expenses/${id}`, noReceipt ? "Expense to approve: no receipt" : "Expense to approve", noReceipt ? `No receipt. Reason given: ${reason}` : undefined, noReceipt);
  revalidatePath("/", "layout");
  go(`/expenses/${id}`, `Claim ${number ?? ""} submitted.`, true);
}

type ExpenseRow = { id: string; number: string | null; owner_id: string; status: string; amount: number; currency: string; category: string };
const expense = (id: string) => get<ExpenseRow>("SELECT id, number, owner_id, status, amount, currency, category FROM hr_expenses WHERE id = ?", id);
const label = (e: ExpenseRow) => `${e.number ?? "claim"} (${e.currency} ${e.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })})`;

/** The employee withdraws a claim that hasn't been decided yet. */
export async function withdrawExpense(id: string) {
  const user = await requireUser();
  const e = expense(id);
  if (!e || e.owner_id !== user.id) go("/expenses", "Only the person who made the claim can withdraw it.");
  if (e!.status !== "Submitted") go(`/expenses/${id}`, "Only a claim that's still waiting for approval can be withdrawn.");
  run("UPDATE hr_expenses SET status = 'Withdrawn', updated_at = datetime('now') WHERE id = ?", id);
  await audit(user, "expense.withdraw", "expense", id, { number: e!.number });
  revalidatePath("/", "layout");
  go(`/expenses/${id}`, "Claim withdrawn.", true);
}

/** Manager / HR: approve, or reject with a reason. Nobody approves their own claim. */
export async function decideExpense(id: string, decision: "Approved" | "Rejected", fd: FormData) {
  const user = await requireUser();
  const back = `/expenses/${id}`;
  const e = expense(id);
  if (!e) go("/expenses", "Claim not found.");
  if (e!.owner_id === user.id) go(back, "You can't approve your own claim. Your manager or HR does.");
  if (!canDecide(user, e!.owner_id)) go(back, "Only their manager or HR can decide this claim.");
  if (e!.status !== "Submitted") go(back, `This claim is already ${e!.status.toLowerCase()}.`);
  const reason = s(fd, "reason", 1000);
  if (decision === "Rejected" && reason.length < 3) go(back, "Give a reason for rejecting it.");
  run("UPDATE hr_expenses SET status = ?, decided_by = ?, decided_at = ?, reject_reason = ?, updated_at = datetime('now') WHERE id = ?",
    decision, user.id, now(), decision === "Rejected" ? reason : null, id);
  await audit(user, `expense.${decision.toLowerCase()}`, "expense", id, { number: e!.number, reason: reason || null });
  notify(e!.owner_id, `${user.name} ${decision.toLowerCase()} your expense ${label(e!)}${decision === "Rejected" ? `: ${reason}` : ""}`, back, { heading: `Expense ${decision.toLowerCase()}` });
  revalidatePath("/", "layout");
  go(back, `Claim ${decision.toLowerCase()}.`, true);
}

/**
 * Manager / HR: mark an approved claim as paid back, with proof of payment (screenshot or PDF of the transfer),
 * the payment date, method and reference. Also adds proof to a claim reimbursed before proof was asked for.
 * The employee is then asked to confirm they received the money.
 */
export async function reimburseExpense(id: string, fd: FormData) {
  const user = await requireUser();
  const back = `/expenses/${id}`;
  const e = get<ExpenseRow & { payment_file_id: string | null }>("SELECT id, number, owner_id, status, amount, currency, category, payment_file_id FROM hr_expenses WHERE id = ?", id);
  if (!e || !canDecide(user, e.owner_id)) go("/expenses", "Only their manager or HR can mark a claim as reimbursed.");
  const adding = e!.status === "Reimbursed" && !e!.payment_file_id;
  if (e!.status !== "Approved" && !adding) go(back, "Only an approved claim can be marked as reimbursed.");
  const date = s(fd, "payment_date", 10), method = s(fd, "payment_method", 40), ref = s(fd, "payment_reference", 120);
  if (!isDate(date) || date > hrNow().day) go(back, "Enter the payment date (not in the future).");
  if (!PAYMENT_METHODS.includes(method)) go(back, "Choose how it was paid.");
  const { upload, error } = await readUpload(fd.get("payment_proof"));
  if (error) go(back, error);
  if (!upload) go(back, "Attach the payment confirmation (a screenshot or PDF of the transfer).");
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "expense", id))) go(back, "Not saved: that password isn't right.");
  tx(() => {
    const fileId = saveFile(e!.owner_id, "payment-proof", upload!, user.id);
    if (adding) run("UPDATE hr_expenses SET payment_file_id = ?, payment_date = ?, payment_method = ?, payment_reference = ?, updated_at = datetime('now') WHERE id = ?", fileId, date, method, ref || null, id);
    else run(`UPDATE hr_expenses SET status = 'Reimbursed', reimbursed_by = ?, reimbursed_at = ?, payment_file_id = ?, payment_date = ?, payment_method = ?, payment_reference = ?,
      received_at = NULL, receipt_issue = NULL, receipt_issue_at = NULL, updated_at = datetime('now') WHERE id = ?`, user.id, now(), fileId, date, method, ref || null, id);
  });
  await audit(user, adding ? "expense.payment_proof" : "expense.reimburse", "expense", id, { number: e!.number, amount: e!.amount, currency: e!.currency, paid_on: date, method, reference: ref || null });
  notify(e!.owner_id, `Your expense ${label(e!)} has been paid (${method}, ${date}). Please confirm you received it.`, back, { heading: "Expense reimbursed" });
  revalidatePath("/", "layout");
  go(back, adding ? "Payment proof added. The employee has been asked to confirm they received it." : "Marked as reimbursed. The employee has been asked to confirm they received it.", true);
}

/** The employee confirms they received the money, or says they haven't (with a note) so the payer can check. */
export async function acknowledgeExpense(id: string, received: boolean, fd: FormData) {
  const user = await requireUser();
  const back = `/expenses/${id}`;
  const e = get<ExpenseRow & { payment_file_id: string | null; received_at: string | null; reimbursed_by: string | null }>(
    "SELECT id, number, owner_id, status, amount, currency, category, payment_file_id, received_at, reimbursed_by FROM hr_expenses WHERE id = ?", id);
  if (!e || e.owner_id !== user.id) go("/expenses", "Only the person who made the claim can confirm the payment.");
  if (e!.status !== "Reimbursed" || !e!.payment_file_id) go(back, "There's no payment to confirm yet.");
  if (e!.received_at) go(back, "You've already confirmed this payment.", true);
  if (received) {
    run("UPDATE hr_expenses SET received_at = ?, receipt_issue = NULL, receipt_issue_at = NULL, updated_at = datetime('now') WHERE id = ?", now(), id);
    await audit(user, "expense.received", "expense", id, { number: e!.number });
    if (e!.reimbursed_by) notify(e!.reimbursed_by, `${user.name} confirmed they received the payment for ${label(e!)}`, back, { heading: "Payment received", email: false });
    revalidatePath("/", "layout");
    go(back, "Thanks. You've confirmed you received the payment.", true);
  }
  const note = s(fd, "note", 500);
  if (!note) go(back, "Say what's wrong, e.g. the money hasn't arrived or the amount is different.");
  run("UPDATE hr_expenses SET receipt_issue = ?, receipt_issue_at = ?, updated_at = datetime('now') WHERE id = ?", note, now(), id);
  await audit(user, "expense.not_received", "expense", id, { number: e!.number, note });
  if (e!.reimbursed_by) notify(e!.reimbursed_by, `${user.name} says they haven't received the payment for ${label(e!)}: ${note}`, back, { heading: "Payment not received" });
  revalidatePath("/", "layout");
  go(back, "Sent. The person who paid will check and get back to you.", true);
}
