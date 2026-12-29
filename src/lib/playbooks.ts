import "server-only";
import { all, get } from "./db";
import type { SessionUser } from "./auth/session";
import type { PlaybookKind } from "./playbook-types";

/**
 * Playbook training. A Super Admin uploads a playbook: a self-contained HTML page, or slides, a video, a PDF or another file
 * (see playbook-types.ts). Everyone with the module opens it inside the HRM and confirms. Uploading a new copy raises the
 * version, so people confirm again. An HTML page is shown in a sandboxed frame (its own scripts run, but it can't touch the HRM or the sign-in).
 */
/** Only a Super Admin adds, replaces and removes playbooks and sees who has read them. */
export const canManagePlaybooks = (user: SessionUser) => user.role === "SUPER_ADMIN";

export type Playbook = {
  id: string; title: string; summary: string | null; size: number; version: number; file_name: string | null;
  kind: PlaybookKind; stored: string | null;
  created_at: string; updated_at: string; updated_by_name: string | null;
};
export type PlaybookWithRead = Playbook & { read_version: number | null; read_at: string | null };

export const playbookState = (p: { version: number; read_version: number | null }) =>
  p.read_version == null ? "To read" : p.read_version < p.version ? "Updated: read again" : "Read";

export function playbooksFor(userId: string): PlaybookWithRead[] {
  return all<PlaybookWithRead>(
    `SELECT p.id, p.title, p.summary, p.size, p.version, p.file_name, p.kind, p.stored, p.created_at, p.updated_at, u.name updated_by_name,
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
