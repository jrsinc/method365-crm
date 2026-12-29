import fs from "node:fs";
import { Readable } from "node:stream";
import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/dal";
import { get } from "@/lib/db";
import { storedExists, storedPath, viewName } from "@/lib/playbook-files";
import { moduleLevel } from "@/lib/roles";

/**
 * A training file, for signed-in people with the module. Parts can be asked for (Range), so a video starts at once and can be
 * skipped through. ?view=1: the PDF copy of slides or a Word file. ?download=1: save the original.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  if (moduleLevel(user.role, "training") === "none") return new NextResponse(null, { status: 404 });
  const { id } = await ctx.params;
  const p = get<{ stored: string | null; mime: string | null; file_name: string | null }>("SELECT stored, mime, file_name FROM hr_playbooks WHERE id = ? AND deactivated_at IS NULL", id);
  if (!p?.stored) return new NextResponse(null, { status: 404 });
  const view = req.nextUrl.searchParams.get("view") === "1";
  const stored = view ? viewName(p.stored) : p.stored;
  if (!storedExists(stored)) return new NextResponse("This file isn't on the server.", { status: 404 });
  const file = storedPath(stored), size = fs.statSync(file).size;
  const mime = view ? "application/pdf" : p.mime ?? "application/octet-stream";
  // Only types a browser shows safely open in the page; anything else is saved.
  const inline = req.nextUrl.searchParams.get("download") !== "1" && /^(application\/pdf|video\/|audio\/|image\/(png|jpeg|gif|webp)$)/.test(mime);
  const name = p.file_name ?? "training-file";
  const headers: Record<string, string> = {
    "Content-Type": mime, "Accept-Ranges": "bytes", "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "frame-ancestors 'self'",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  };
  let start = 0, end = size - 1, status = 200;
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (r && (r[1] || r[2])) {
    if (r[1]) { start = Number(r[1]); if (r[2]) end = Math.min(end, Number(r[2])); } else start = Math.max(0, size - Number(r[2]));
    if (start > end || start >= size) return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  const stream = fs.createReadStream(file, { start, end });
  req.signal.addEventListener("abort", () => stream.destroy());
  return new NextResponse(Readable.toWeb(stream) as ReadableStream, { status, headers });
}
