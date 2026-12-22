"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/dal";
import type { SessionUser } from "../auth/session";
import { confirmEdit } from "../auth/reauth";
import { audit } from "../audit";
import { all, get, newId, run } from "../db";
import { notify } from "../notify";
import { canManagePlaybooks, readPlaybookUpload } from "../playbooks";
import { moduleLevel } from "../roles";

const go = (path: string, msg: string, ok = false): never => redirect(`${path}?${ok ? "ok" : "msg"}=${encodeURIComponent(msg)}`);
const s = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
const blocked = (u: SessionUser) => moduleLevel(u.role, "training") === "none";

/** In-app notice (no email) to everyone who can open Playbook training. */
function tellEveryone(by: SessionUser, title: string, href: string) {
  for (const u of all<{ id: string; role: string }>("SELECT id, role FROM users WHERE active = 1 AND is_system = 0 AND id <> ?", by.id)) {
    if (moduleLevel(u.role, "training") !== "none") notify(u.id, title, href, { heading: "Playbook training", email: false });
  }
}

/** HR: add a playbook from an HTML file. */
export async function addPlaybook(fd: FormData) {
  const user = await requireUser();
  const back = "/training";
  if (blocked(user) || !canManagePlaybooks(user)) go(back, "Only HR can add playbooks.");
  const title = s(fd, "title", 150);
  if (!title) go(back, "Give the playbook a title.");
  const { html, name, size, error } = await readPlaybookUpload(fd.get("file"));
  if (error) go(back, error);
  const id = newId();
  run("INSERT INTO hr_playbooks (id, title, summary, html, size, file_name, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    id, title, s(fd, "summary", 500) || null, html!, size!, name!, user.id, user.id);
  await audit(user, "playbook.add", "playbook", id, { title, file: name, size });
  if (fd.get("notify") === "on") tellEveryone(user, `New playbook to read: ${title}`, `/training/${id}`);
  revalidatePath("/training");
  revalidatePath("/hrm");
  go(`/training/${id}`, `${title} added.`, true);
}

/** HR: change the title / summary, and optionally upload a new copy (which asks everyone to read it again). */
export async function updatePlaybook(id: string, fd: FormData) {
  const user = await requireUser();
  const back = `/training/${id}`;
  if (blocked(user) || !canManagePlaybooks(user)) go(back, "Only HR can change playbooks.");
  const p = get<{ title: string; summary: string | null; version: number }>("SELECT title, summary, version FROM hr_playbooks WHERE id = ? AND deactivated_at IS NULL", id);
  if (!p) go("/training", "That playbook no longer exists.");
  const title = s(fd, "title", 150);
  if (!title) go(back, "Give the playbook a title.");
  const summary = s(fd, "summary", 500) || null;
  const file = fd.get("file");
  const hasFile = !!file && typeof file !== "string" && file.size > 0;
  if (hasFile) {
    const { html, name, size, error } = await readPlaybookUpload(file);
    if (error) go(back, error);
    run("UPDATE hr_playbooks SET title = ?, summary = ?, html = ?, size = ?, file_name = ?, version = version + 1, updated_by = ?, updated_at = datetime('now') WHERE id = ?",
      title, summary, html!, size!, name!, user.id, id);
    await audit(user, "playbook.replace", "playbook", id, { title, file: name, size, version: { from: p!.version, to: p!.version + 1 } });
    if (fd.get("notify") === "on") tellEveryone(user, `Playbook updated, please read it again: ${title}`, back);
  } else {
    run("UPDATE hr_playbooks SET title = ?, summary = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?", title, summary, user.id, id);
    await audit(user, "playbook.update", "playbook", id, { title: { from: p!.title, to: title }, summary_changed: p!.summary !== summary });
  }
  revalidatePath("/training");
  revalidatePath("/hrm");
  go(back, hasFile ? `New copy uploaded (version ${p!.version + 1}). Everyone is asked to read it again.` : "Saved.", true);
}

/** HR: remove a playbook. Needs the password; recorded in the audit trail. */
export async function removePlaybook(id: string, fd: FormData) {
  const user = await requireUser();
  const back = `/training/${id}`;
  if (blocked(user) || !canManagePlaybooks(user)) go(back, "Only HR can remove playbooks.");
  const p = get<{ title: string }>("SELECT title FROM hr_playbooks WHERE id = ? AND deactivated_at IS NULL", id);
  if (!p) go("/training", "That playbook no longer exists.");
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "playbook", id))) go(back, "Not removed: that password isn't right.");
  run("UPDATE hr_playbooks SET deactivated_at = datetime('now') WHERE id = ?", id);
  await audit(user, "playbook.remove", "playbook", id, { title: p!.title });
  revalidatePath("/training");
  revalidatePath("/hrm");
  go("/training", `${p!.title} removed.`, true);
}

/** Anyone with the module: confirm they've read the current version. */
export async function confirmPlaybookRead(id: string) {
  const user = await requireUser();
  const back = `/training/${id}`;
  if (blocked(user)) go("/training", "Playbook training isn't part of your access role.");
  const p = get<{ title: string; version: number }>("SELECT title, version FROM hr_playbooks WHERE id = ? AND deactivated_at IS NULL", id);
  if (!p) go("/training", "That playbook no longer exists.");
  run(`INSERT INTO hr_playbook_reads (playbook_id, user_id, version, read_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT (playbook_id, user_id) DO UPDATE SET version = excluded.version, read_at = excluded.read_at`, id, user.id, p!.version);
  await audit(user, "playbook.read", "playbook", id, { title: p!.title, version: p!.version, employee: user.id });
  revalidatePath("/training");
  revalidatePath("/hrm");
  go(back, `Thanks. You've confirmed you read ${p!.title}.`, true);
}
