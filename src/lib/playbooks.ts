import "server-only";
import { all, get } from "./db";
import type { SessionUser } from "./auth/session";
import { isHr } from "./hrm";

/**
 * Playbook training. HR uploads a playbook as one self-contained HTML page; everyone with the module reads it
 * inside the HRM and confirms they've read it. Uploading a new copy raises the version, so people confirm again.
 * The page is shown in a sandboxed frame (its own scripts run, but it can't touch the HRM or the sign-in).
 */
export const MAX_PLAYBOOK_BYTES = 5 * 1024 * 1024;

/** HR (and Super Admin) add, replace and remove playbooks and see who has read them. */
export const canManagePlaybooks = (user: SessionUser) => isHr(user.role);

export type Playbook = {
  id: string; title: string; summary: string | null; size: number; version: number; file_name: string | null;
  created_at: string; updated_at: string; updated_by_name: string | null;
};
export type PlaybookWithRead = Playbook & { read_version: number | null; read_at: string | null };

export const playbookState = (p: { version: number; read_version: number | null }) =>
  p.read_version == null ? "To read" : p.read_version < p.version ? "Updated: read again" : "Read";

export function playbooksFor(userId: string): PlaybookWithRead[] {
  return all<PlaybookWithRead>(
    `SELECT p.id, p.title, p.summary, p.size, p.version, p.file_name, p.created_at, p.updated_at, u.name updated_by_name,
            r.version read_version, r.read_at
       FROM hr_playbooks p LEFT JOIN users u ON u.id = p.updated_by
       LEFT JOIN hr_playbook_reads r ON r.playbook_id = p.id AND r.user_id = ?
      WHERE p.deactivated_at IS NULL ORDER BY p.title COLLATE NOCASE`, userId);
}

export function playbookFor(id: string, userId: string): PlaybookWithRead | undefined {
  return playbooksFor(userId).find((p) => p.id === id);
}

/** Playbooks this person hasn't confirmed at the current version (for the HRM home page). */
export const unreadPlaybooks = (userId: string) => playbooksFor(userId).filter((p) => playbookState(p) !== "Read");

/** Active people and whether they've confirmed this playbook (current version). */
export function playbookReaders(id: string, version: number) {
  return all<{ id: string; name: string; department: string | null; read_version: number | null; read_at: string | null }>(
    `SELECT u.id, u.name, u.department, r.version read_version, r.read_at
       FROM users u LEFT JOIN hr_playbook_reads r ON r.user_id = u.id AND r.playbook_id = ?
      WHERE u.active = 1 AND u.is_system = 0 ORDER BY COALESCE(r.version = ?, 0) DESC, u.name COLLATE NOCASE`, id, version);
}

/** How many active people have confirmed each playbook's current version. */
export function readCounts(): Record<string, number> {
  const rows = all<{ id: string; n: number }>(
    `SELECT p.id, (SELECT COUNT(*) FROM hr_playbook_reads r JOIN users u ON u.id = r.user_id
                    WHERE r.playbook_id = p.id AND r.version = p.version AND u.active = 1 AND u.is_system = 0) n
       FROM hr_playbooks p WHERE p.deactivated_at IS NULL`);
  return Object.fromEntries(rows.map((r) => [r.id, r.n]));
}

export const activePeople = () => get<{ n: number }>("SELECT COUNT(*) n FROM users WHERE active = 1 AND is_system = 0")?.n ?? 0;

/** Checks an uploaded playbook: an HTML page, UTF-8, at most 5 MB. */
export async function readPlaybookUpload(file: FormDataEntryValue | null): Promise<{ html?: string; name?: string; size?: number; error?: string }> {
  if (!file || typeof file === "string" || file.size === 0) return { error: "Choose the playbook's HTML file." };
  if (file.size > MAX_PLAYBOOK_BYTES) return { error: "That file is over 5 MB." };
  if (!/\.html?$/i.test(file.name)) return { error: "Upload the playbook as an .html file." };
  const bytes = Buffer.from(await file.arrayBuffer());
  let html: string;
  try { html = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return { error: "That file isn't a readable HTML page (it must be UTF-8 text)." }; }
  html = html.replace(/^\uFEFF/, "");
  if (!/<(!doctype html|html)[\s>]/i.test(html.slice(0, 2000))) return { error: "That file doesn't look like an HTML page." };
  return { html, name: file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120), size: bytes.length };
}
