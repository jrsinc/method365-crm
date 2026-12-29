import "server-only";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DATABASE_FILE } from "./db";
import { EXT, extOf, fileProblem, type PlaybookKind } from "./playbook-types";

/**
 * Training files (slides, videos, PDFs…) are kept as files next to the database, not in it: a few videos would make every
 * backup huge. HTML playbooks stay in the database.
 */
const DIR = path.join(/*turbopackIgnore: true*/ path.dirname(path.resolve(/*turbopackIgnore: true*/ DATABASE_FILE)), "playbooks");
const TMP = path.join(/*turbopackIgnore: true*/ DIR, "uploading");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STORED = /^[\w-]+\.[a-z0-9]{2,5}$/;
/** Never fill the disk: the database needs room to keep working. */
const KEEP_FREE = 1024 * 1024 * 1024;

const partFile = (userId: string, uploadId: string) => (UUID.test(uploadId) ? path.join(/*turbopackIgnore: true*/ TMP, `${userId.replace(/[^\w-]/g, "")}_${uploadId}.part`) : null);
export const storedPath = (stored: string) => { if (!STORED.test(stored)) throw new Error("Bad file name"); return path.join(/*turbopackIgnore: true*/ DIR, stored); };
export const storedExists = (stored: string | null) => !!stored && STORED.test(stored) && fs.existsSync(storedPath(stored));

/** Adds one piece of an upload. The piece must start where the file ends (a repeated piece is written again). */
export function appendPiece(userId: string, uploadId: string, offset: number, bytes: Buffer, total: number, name: string): { error?: string } {
  const file = partFile(userId, uploadId);
  if (!file || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(total) || offset + bytes.length > total) return { error: "The upload was interrupted. Try again." };
  const problem = fileProblem(name, total);
  if (problem) return { error: problem };
  if (offset === 0) {
    fs.mkdirSync(TMP, { recursive: true });
    // Uploads given up more than a day ago.
    for (const f of fs.readdirSync(TMP)) {
      const p = path.join(/*turbopackIgnore: true*/ TMP, f);
      try { if (f.endsWith(".part") && Date.now() - fs.statSync(p).mtimeMs > 86_400_000) fs.rmSync(p, { force: true }); } catch { /* gone already */ }
    }
    const disk = fs.statfsSync(TMP);
    if (disk.bavail * disk.bsize - total < KEEP_FREE) return { error: "There isn't enough free space on the server for that file." };
  }
  const have = fs.existsSync(file) ? fs.statSync(file).size : 0;
  if (have < offset) return { error: "The upload was interrupted. Try again." };
  if (have > offset) fs.truncateSync(file, offset);
  fs.appendFileSync(file, bytes);
  return {};
}

function looksRight(head: Buffer, sig: string) {
  const at = (i: number, t: string) => head.subarray(i, i + t.length).toString("latin1") === t;
  switch (sig) {
    case "pdf": return head.subarray(0, 1024).includes("%PDF-");
    case "zip": return at(0, "PK\x03\x04");
    case "ole": return head.subarray(0, 4).toString("hex") === "d0cf11e0";
    case "ftyp": return ["ftyp", "moov", "mdat", "wide", "free"].some((t) => at(4, t));
    case "webm": return head.subarray(0, 4).toString("hex") === "1a45dfa3";
    case "mp3": return at(0, "ID3") || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
    case "wav": return at(0, "RIFF") && at(8, "WAVE");
    case "png": return at(1, "PNG");
    case "jpg": return head[0] === 0xff && head[1] === 0xd8;
    case "gif": return at(0, "GIF8");
    case "webp": return at(0, "RIFF") && at(8, "WEBP");
    default: return true;
  }
}

export type TakenFile = { kind: PlaybookKind; mime: string; stored: string | null; html: string; name: string; size: number };

/** Takes a finished upload: checks it is what its name says and moves it into place (an HTML page is returned as text instead). */
export function takeUpload(userId: string, uploadId: string, rawName: string, total: number): { file?: TakenFile; error?: string } {
  const part = partFile(userId, uploadId);
  if (!part || !fs.existsSync(part)) return { error: "The file didn't arrive. Try again." };
  const drop = (error: string) => { fs.rmSync(part, { force: true }); return { error }; };
  const size = fs.statSync(part).size;
  if (size !== total) return drop("The file didn't arrive completely. Try again.");
  const problem = fileProblem(rawName, size);
  if (problem) return drop(problem);
  const ext = extOf(rawName), t = EXT[ext];
  const name = rawName.replace(/[^\p{L}\p{N}_.\- ()]+/gu, "_").slice(-120);
  if (t.kind === "html") {
    let html: string;
    try { html = new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(part)); } catch { return drop("That file isn't a readable HTML page (it must be UTF-8 text)."); }
    if (!/<(!doctype html|html)[\s>]/i.test(html.slice(0, 2000))) return drop("That file doesn't look like an HTML page.");
    fs.rmSync(part, { force: true });
    return { file: { kind: "html", mime: t.mime, stored: null, html, name, size } };
  }
  const head = Buffer.alloc(1024), fd = fs.openSync(part, "r");
  try { fs.readSync(fd, head, 0, 1024, 0); } finally { fs.closeSync(fd); }
  if (!looksRight(head, t.sig)) return drop(`That doesn't look like a real .${ext} file. If it has a password or was renamed, save it again and retry.`);
  const stored = `${uploadId}.${ext}`;
  fs.renameSync(part, storedPath(stored));
  return { file: { kind: t.kind, mime: t.mime, stored, html: "", name, size } };
}

export function deleteStored(stored: string | null) {
  if (!stored || !STORED.test(stored)) return;
  for (const f of [stored, `${stored.replace(/\.\w+$/, "")}-view.pdf`]) {
    try { fs.rmSync(storedPath(f), { force: true }); } catch (e) { console.error("[playbooks] could not delete", f, e); }
  }
}

/* ---------- slides and documents: a PDF copy to read in the page (needs LibreOffice on the server) ---------- */

export const viewName = (stored: string) => `${stored.replace(/\.\w+$/, "")}-view.pdf`;
const office = () => [process.env.SOFFICE_PATH, "/usr/bin/soffice", "/usr/bin/libreoffice", "/snap/bin/libreoffice", "C:/Program Files/LibreOffice/program/soffice.exe"]
  .find((p): p is string => !!p && fs.existsSync(/*turbopackIgnore: true*/ p));

const g = globalThis as unknown as { __pbView?: { queue: Promise<void>; state: Map<string, "working" | "failed"> } };
export type ViewState = "ready" | "working" | "failed" | "unavailable";

/** The PDF copy of a slides or Word file; starts making it when it doesn't exist yet (one at a time). */
export function pdfView(stored: string): ViewState {
  if (storedExists(viewName(stored))) return "ready";
  const jobs = (g.__pbView ??= { queue: Promise.resolve(), state: new Map() });
  const now = jobs.state.get(stored);
  if (now) return now;
  const bin = office();
  if (!bin || !storedExists(stored)) return "unavailable";
  jobs.state.set(stored, "working");
  jobs.queue = jobs.queue.then(() => convert(bin, stored)).then(
    () => { jobs.state.delete(stored); },
    (e) => { jobs.state.set(stored, "failed"); console.error("[playbooks] PDF copy failed for", stored, e); });
  return "working";
}

async function convert(bin: string, stored: string) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "m365-pb-"));
  try {
    await new Promise<void>((ok, no) => execFile(/*turbopackIgnore: true*/ bin,
      [`-env:UserInstallation=${pathToFileURL(path.join(/*turbopackIgnore: true*/ work, "profile")).href}`, "--headless", "--convert-to", "pdf", "--outdir", work, storedPath(stored)],
      { timeout: 300_000, windowsHide: true }, (e) => (e ? no(e) : ok())));
    const made = path.join(/*turbopackIgnore: true*/ work, stored.replace(/\.\w+$/, ".pdf"));
    // Copied under a temporary name first, so a half-written copy is never shown.
    const target = storedPath(viewName(stored));
    fs.copyFileSync(made, `${target}.tmp`);
    if (storedExists(stored)) fs.renameSync(`${target}.tmp`, target); else fs.rmSync(`${target}.tmp`, { force: true });
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}
