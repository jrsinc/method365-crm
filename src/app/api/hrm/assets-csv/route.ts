import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { assetManager, inventoryRows } from "@/lib/hrm-assets";
import { moduleLevel } from "@/lib/roles";

/** The inventory, or the assets assigned to employees, as CSV (managers and HR, same filters and visibility as the page). */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (moduleLevel(user.role, "assets") === "none" || !assetManager(user)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const assigned = sp.get("view") === "assigned";
  const q = sp.get("q") || undefined;
  const rows = assigned
    ? inventoryRows(user, { status: "Assigned", holder: sp.get("holder") || undefined, q }, 50_000)
    : inventoryRows(user, { q, status: sp.get("status") || undefined, category: sp.get("category") || undefined }, 50_000);
  const header = ["Tag", "Asset", "Category", "Model number", "Serial number", "Condition", "Personal or team", "Location", "Status", "Held by", "Assigned", "Receipt", "Purchase date", "Cost", "Currency"];
  const lines = rows.map((a) => [a.tag, a.name, a.category, a.model_number, a.serial_number, a.condition, a.scope, a.location ?? "Not fixed to a site", a.status, a.holder,
    a.assigned_at, a.status === "Assigned" ? a.receipt : "", a.purchase_date, a.cost, a.currency]);
  await audit(user, "export", "assets", null, { view: assigned ? "assigned" : "inventory", rows: lines.length });
  return new NextResponse("﻿" + toCsv([header, ...lines]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="assets-${assigned ? "assigned-" : ""}${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
}
