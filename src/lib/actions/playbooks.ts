"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/dal";
import type { SessionUser } from "../auth/session";
import { confirmEdit } from "../auth/reauth";
import { audit } from "../audit";
import { all, get, newId, run } from "../db";
import { notify } from "../notify";
import { deleteStored, takeUpload } from "../playbook-files";
import { canManagePlaybooks } from "../playbooks";
import { moduleLevel } from "../roles";
import { nextNumber } from "../settings";

const go = (path: string, msg: string, ok = false): never => redirect(`${path}?${ok ? "ok" : "msg"}=${encodeURIComponent(msg)}`);
const s = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
const blocked = (u: SessionUser) => moduleLevel(u.role, "training") === "none";

/** In-app notice (no email) to everyone who can open Playbook training. */
function tellEveryone(by: SessionUser, title: string, href: string) {
  for (const u of all<{ id: string; role: string }>("SELECT id, role FROM users WHERE active = 1 AND is_system = 0 AND id <> ?", by.id)) {
    if (moduleLevel(u.role, "training") !== "none") notify(u.id, title, href, { heading: "Playbook training", email: false });
  }
}

/** The file the form sent up in pieces (see api/hrm/playbook-upload), or undefined when none was chosen. */
function uploaded(user: SessionUser, fd: FormData) {
  const uploadId = s(fd, "upload_id", 40);
  return uploadId ? takeUpload(user.id, uploadId, s(fd, "upload_name", 300), Number(fd.get("upload_size"))) : undefined;
}

/** Super Admin: add a playbook: a web page, slides, a video, a PDF or another training file. */
export async function addPlaybook(fd: FormData) {
  const user = await requireUser();
  const back = "/training";
  if (blocked(user) || !canManagePlaybooks(user)) go(back, "Only a Super Admin can add playbooks.");
  const title = s(fd, "title", 150);
  if (!title) go(back, "Give the playbook a title.");
  const up = uploaded(user, fd);
  if (!up?.file) go(back, up?.error ?? "Choose a file to add.");
  const f = up!.file!;
  const id = newId();
  run("INSERT INTO hr_playbooks (id, title, summary, html, size, file_name, kind, mime, stored, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id, title, s(fd, "summary", 500) || null, f.html, f.size, f.name, f.kind, f.mime, f.stored, user.id, user.id);
  await audit(user, "playbook.add", "playbook", id, { title, file: f.name, type: f.kind, size: f.size });
  if (fd.get("notify") === "on") tellEveryone(user, `New playbook to read: ${title}`, `/training/${id}`);
  revalidatePath("/training");
  revalidatePath("/hrm");
  go(`/training/${id}`, `${title} added.`, true);
}

/** Super Admin: change the title / summary, and optionally upload a new copy (which asks everyone to read it again). */
export async function updatePlaybook(id: string, fd: FormData) {
  const user = await requireUser();
  const back = `/training/${id}`;
  if (blocked(user) || !canManagePlaybooks(user)) go(back, "Only a Super Admin can change playbooks.");
  const p = get<{ title: string; summary: string | null; version: number; stored: string | null }>("SELECT title, summary, version, stored FROM hr_playbooks WHERE id = ? AND deactivated_at IS NULL", id);
  if (!p) go("/training", "That playbook no longer exists.");
  const title = s(fd, "title", 150);
  if (!title) go(back, "Give the playbook a title.");
  const summary = s(fd, "summary", 500) || null;
  const up = uploaded(user, fd);
  if (up?.error) go(back, up.error);
  const f = up?.file;
  if (f) {
    run("UPDATE hr_playbooks SET title = ?, summary = ?, html = ?, size = ?, file_name = ?, kind = ?, mime = ?, stored = ?, version = version + 1, updated_by = ?, updated_at = datetime('now') WHERE id = ?",
      title, summary, f.html, f.size, f.name, f.kind, f.mime, f.stored, user.id, id);
    deleteStored(p!.stored);
    await audit(user, "playbook.replace", "playbook", id, { title, file: f.name, type: f.kind, size: f.size, version: { from: p!.version, to: p!.version + 1 } });
    if (fd.get("notify") === "on") tellEveryone(user, `Playbook updated, please read it again: ${title}`, back);
  } else {
    run("UPDATE hr_playbooks SET title = ?, summary = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?", title, summary, user.id, id);
    await audit(user, "playbook.update", "playbook", id, { title: { from: p!.title, to: title }, summary_changed: p!.summary !== summary });
  }
  revalidatePath("/training");
  revalidatePath("/hrm");
  go(back, f ? `New copy uploaded (version ${p!.version + 1}). Everyone is asked to read it again.` : "Saved.", true);
}

/** Super Admin: remove a playbook. Needs the password; recorded in the audit trail. */
export async function removePlaybook(id: string, fd: FormData) {
  const user = await requireUser();
  const back = `/training/${id}`;
  if (blocked(user) || !canManagePlaybooks(user)) go(back, "Only a Super Admin can remove playbooks.");
  const p = get<{ title: string; stored: string | null }>("SELECT title, stored FROM hr_playbooks WHERE id = ? AND deactivated_at IS NULL", id);
  if (!p) go("/training", "That playbook no longer exists.");
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "playbook", id))) go(back, "Not removed: that password isn't right.");
  run("UPDATE hr_playbooks SET deactivated_at = datetime('now') WHERE id = ?", id);
  deleteStored(p!.stored);
  await audit(user, "playbook.remove", "playbook", id, { title: p!.title });
  revalidatePath("/training");
  revalidatePath("/hrm");
  go("/training", `${p!.title} removed.`, true);
}

/** A comment on a playbook becomes a support ticket for the Super Admins. Returns the ticket number. */
function commentTicket(user: SessionUser, id: string, title: string, version: number, comment: string) {
  const ticketId = newId();
  const number = nextNumber("tickets");
  run("INSERT INTO tickets (id, number, subject, category, priority, status, page_url, description, created_by) VALUES (?, ?, ?, 'Question', 'Medium', 'New', ?, ?, ?)",
    ticketId, number, `Playbook comment: ${title}`.slice(0, 200), `/training/${id}`, `${comment}\n\n(Playbook: ${title}, version ${version})`, user.id);
  for (const a of all<{ id: string }>("SELECT id FROM users WHERE role = 'SUPER_ADMIN' AND active = 1 AND is_system = 0")) {
    if (a.id !== user.id) notify(a.id, `${user.name} raised ticket ${number}: Playbook comment on ${title}`, `/tickets/${ticketId}`,
      { heading: "New support ticket", details: `Question · Medium\n\n${comment.slice(0, 1500)}` });
  }
  return { ticketId, number };
}

/** Anyone with the module: tick "read successfully" for the current version, with an optional comment (sent as a support ticket). */
export async function confirmPlaybookRead(id: string, fd: FormData) {
  const user = await requireUser();
  const back = `/training/${id}`;
  if (blocked(user)) go("/training", "Playbook training isn't part of your access role.");
  const p = get<{ title: string; version: number }>("SELECT title, version FROM hr_playbooks WHERE id = ? AND deactivated_at IS NULL", id);
  if (!p) go("/training", "That playbook no longer exists.");
  if (fd.get("read_ok") !== "on") go(back, "Tick \"I have read this playbook successfully\" first.");
  const comment = s(fd, "comment", 2000);
  run(`INSERT INTO hr_playbook_reads (playbook_id, user_id, version, read_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT (playbook_id, user_id) DO UPDATE SET version = excluded.version, read_at = excluded.read_at`, id, user.id, p!.version);
  const t = comment ? commentTicket(user, id, p!.title, p!.version, comment) : null;
  await audit(user, "playbook.read", "playbook", id, { title: p!.title, version: p!.version, employee: user.id, ticket: t?.number ?? null });
  revalidatePath("/training");
  revalidatePath("/hrm");
  revalidatePath("/tickets");
  go(back, `Thanks. You've confirmed you read ${p!.title}.${t ? ` Your comment was sent to the admin as ticket ${t.number}.` : ""}`, true);
}

/** Anyone with the module: send a comment or question on a playbook (after reading it too). It becomes a support ticket. */
export async function commentOnPlaybook(id: string, fd: FormData) {
  const user = await requireUser();
  const back = `/training/${id}`;
  if (blocked(user)) go("/training", "Playbook training isn't part of your access role.");
  const p = get<{ title: string; version: number }>("SELECT title, version FROM hr_playbooks WHERE id = ? AND deactivated_at IS NULL", id);
  if (!p) go("/training", "That playbook no longer exists.");
  const comment = s(fd, "comment", 2000);
  if (!comment) go(back, "Write your comment first.");
  const t = commentTicket(user, id, p!.title, p!.version, comment);
  await audit(user, "playbook.comment", "playbook", id, { title: p!.title, version: p!.version, employee: user.id, ticket: t.number });
  revalidatePath("/tickets");
  go(back, `Comment sent to the admin as ticket ${t.number}. You'll see replies under Support tickets.`, true);
}
