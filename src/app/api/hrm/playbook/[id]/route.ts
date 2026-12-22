import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/dal";
import { get } from "@/lib/db";
import { moduleLevel } from "@/lib/roles";

/**
 * A playbook's HTML page, for the frame on /training/[id]. Signed-in people with the module only.
 * Served sandboxed (no same-origin access), so the page's own scripts run but can't read the HRM, its cookies or its data,
 * even if someone opens this address directly.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new NextResponse(null, { status: 401 });
  if (moduleLevel(user.role, "training") === "none") return new NextResponse(null, { status: 404 });
  const { id } = await ctx.params;
  const p = get<{ html: string }>("SELECT html FROM hr_playbooks WHERE id = ? AND deactivated_at IS NULL", id);
  if (!p) return new NextResponse(null, { status: 404 });
  return new NextResponse(p.html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; frame-ancestors 'self'",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
