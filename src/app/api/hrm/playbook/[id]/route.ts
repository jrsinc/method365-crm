import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/dal";
import { get } from "@/lib/db";
import { moduleLevel } from "@/lib/roles";

/** A floating "Back to HRM" button on the full-screen view (bottom left, clear of the playbook's own sticky menu). */
function backBar(id: string, title: string) {
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<a id="m365-back" href="/training/${encodeURIComponent(id)}" title="Back to ${esc(title)} in the HRM" style="position:fixed;left:16px;bottom:16px;z-index:2147483647;display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:999px;background:#0f2c4a;color:#fff;text-decoration:none;font:600 14px/1 system-ui,-apple-system,'Segoe UI',sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.25)">&larr; Back to HRM</a>`;
}

/**
 * A playbook's HTML page: in the frame on /training/[id], or full screen (?full=1) with a "Back to HRM" bar.
 * Signed-in people with the module only. Served sandboxed (no same-origin access), so the page's own scripts run
 * but can't read the HRM, its cookies or its data.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  if (moduleLevel(user.role, "training") === "none") return new NextResponse(null, { status: 404 });
  const { id } = await ctx.params;
  const p = get<{ html: string; title: string }>("SELECT html, title FROM hr_playbooks WHERE id = ? AND deactivated_at IS NULL", id);
  if (!p) return new NextResponse(null, { status: 404 });
  let html = p.html;
  if (req.nextUrl.searchParams.get("full") === "1") {
    const bar = backBar(id, p.title);
    html = /<body[^>]*>/i.test(html) ? html.replace(/<body[^>]*>/i, (m) => m + bar) : bar + html;
  }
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
