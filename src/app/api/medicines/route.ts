import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/dal";

const DIR = path.join(process.cwd(), "src", "content", "medicines");
const BACK = `<a href="/medicines" style="position:fixed;left:16px;bottom:16px;z-index:2147483647;padding:12px 16px;border-radius:999px;background:#1d5fa8;color:#fff;text-decoration:none;font:600 14px/1 system-ui,-apple-system,'Segoe UI',sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.35)">&larr; Back</a>`;

let cached: Promise<string> | null = null;
/**
 * The module as one page: its medicine list and logo are put inside it, because the sandboxed page has no sign-in
 * of its own to fetch them with. Links to FDA sites open in a new tab (they refuse to be shown in a frame).
 */
async function build() {
  const [html, data, logo] = await Promise.all([
    fs.readFile(path.join(DIR, "index.html"), "utf8"), fs.readFile(path.join(DIR, "data.js"), "utf8"), fs.readFile(path.join(DIR, "jrs-logo.png")),
  ]);
  return html
    .replace(/<script src="data\.js"><\/script>/, () => `<script>${data}</script>`)
    .replace('src="jrs-logo.png"', () => `src="data:image/png;base64,${logo.toString("base64")}"`)
    .replace(/href="https:\/\/(?!fonts\.)/g, 'target="_blank" rel="noopener noreferrer" href="https://');
}

/** Medicines training, for every signed-in user: in the frame on /medicines, or full screen (?full=1) with a Back button. */
export async function GET(req: NextRequest) {
  if (!(await currentUser())) return NextResponse.redirect(new URL("/login", req.url));
  cached ??= build().catch((e) => { cached = null; throw e; });
  let html = await cached;
  if (req.nextUrl.searchParams.get("full") === "1") html = html.replace(/<body[^>]*>/i, (m) => m + BACK);
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; frame-ancestors 'self'",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
