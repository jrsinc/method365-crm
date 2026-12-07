import "server-only";
import { get, newId, run } from "./db";
import type { SessionUser } from "./auth/session";
import { inMyTeam } from "./records";
import { isHr } from "./hrm";
import { moduleLevel } from "./roles";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

const TYPES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  { mime: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", ext: "png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/webp", ext: "webp", test: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
  { mime: "application/pdf", ext: "pdf", test: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
];

export type Upload = { bytes: Buffer; mime: string; name: string; size: number };

/** Checks an uploaded file: JPG, PNG, WebP or PDF (by its content, not its name), up to 10 MB. */
export async function readUpload(file: FormDataEntryValue | null, only?: "pdf"): Promise<{ upload?: Upload; error?: string }> {
  if (!file || typeof file === "string" || file.size === 0) return {};
  if (file.size > MAX_FILE_BYTES) return { error: "That file is over 10 MB." };
  const bytes = Buffer.from(await file.arrayBuffer());
  const t = TYPES.find((x) => x.test(bytes));
  if (!t || (only === "pdf" && t.mime !== "application/pdf")) return { error: only === "pdf" ? "Upload a PDF file." : "Upload a JPG, PNG, WebP or PDF file." };
  const base = (file.name || "file").replace(/[^\w.\- ()]+/g, "_").replace(/\.[^.]*$/, "").slice(0, 80) || "file";
  return { upload: { bytes, mime: t.mime, name: `${base}.${t.ext}`, size: bytes.length } };
}

/** Stores a file for an employee (no owner for inventory photos); `kind` says what it belongs to (document, receipt, payslip, asset…). */
export function saveFile(ownerId: string | null, kind: string, u: Upload, by: string) {
  const id = newId();
  run("INSERT INTO hr_files (id, owner_id, kind, name, mime, size, data, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    id, ownerId, kind, u.name, u.mime, u.size, u.bytes, by);
  return id;
}

/**
 * Only the employee the file belongs to, people above them in the Organogram, and HR. Inventory photos of assets
 * (no owner) can be seen by anyone who can open Assets.
 */
export function canOpenFile(user: SessionUser, fileId: string) {
  const f = get<{ owner_id: string | null; kind: string }>("SELECT owner_id, kind FROM hr_files WHERE id = ?", fileId);
  if (!f) return false;
  if (f.kind === "asset" && !f.owner_id) return moduleLevel(user.role, "assets") !== "none";
  return f.owner_id === user.id || isHr(user.role) || inMyTeam(user, f.owner_id);
}

/** Approvers for an employee's timesheet, expense or similar: HR or anyone above them, never the employee. */
export const canDecide = (user: SessionUser, ownerId: string) => ownerId !== user.id && (isHr(user.role) || inMyTeam(user, ownerId));
