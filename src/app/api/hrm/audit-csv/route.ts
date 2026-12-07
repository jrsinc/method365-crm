import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { hrNow } from "@/lib/hrm";
import { AUDIT_MODULES, actionLabel, auditRows, canSeeAuditTrail, device, roleName, summary } from "@/lib/hrm-audit";
import { moduleLevel } from "@/lib/roles";

const isDay = (d: string | null): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);

/** The HRM audit trail as CSV, with the page's filters and visibility (up to 50,000 entries). */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (moduleLevel(user.role, "audit-trail") === "none" || !canSeeAuditTrail(user)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const today = hrNow().day;
  const from = isDay(sp.get("from")) ? sp.get("from")! : new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
  const to = isDay(sp.get("to")) ? sp.get("to")! : today;
  const mod = AUDIT_MODULES.includes(sp.get("module") ?? "") ? sp.get("module")! : undefined;
  const result = ["ok", "failed"].includes(sp.get("result") ?? "") ? sp.get("result")! : undefined;
  const rows = auditRows(user, { from, to, employee: sp.get("employee") || undefined, module: mod, result, q: (sp.get("q") || "").slice(0, 100) || undefined }, 50_000);
  const header = ["Time (UTC)", "User", "Email", "Role", "Action", "Action code", "Module", "Record ID", "Employee", "What changed", "Result", "Error", "IP address", "Device", "User agent"];
  const lines = rows.map((r) => [r.created_at, r.user_name ?? "System", r.user_email, roleName(r.role), actionLabel(r.action), r.action, r.module, r.entity_id,
    r.subject_name, summary(r.detail), r.result === "failed" ? "Failed" : "Success", r.error, r.ip, device(r.user_agent), r.user_agent]);
  await audit(user, "export", "audit-trail", null, { from, to, rows: lines.length });
  return new NextResponse("﻿" + toCsv([header, ...lines]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="audit-trail-${from}-to-${to}.csv"`, "Cache-Control": "no-store" },
  });
}
