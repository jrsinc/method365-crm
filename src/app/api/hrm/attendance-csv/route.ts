import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { attendanceRows } from "@/lib/hrm-reports";
import { moduleLevel } from "@/lib/roles";

/** Attendance report as CSV, with the same filters and the same visibility as the page. */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (moduleLevel(user.role, "attendance") === "none") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const rows = attendanceRows(user, { from: sp.get("from") ?? "", to: sp.get("to") ?? "", owner: sp.get("owner") || undefined, location: sp.get("location") || undefined }, 50_000);
  const header = ["Date", "Employee", "Location", "Time in", "Time out", "Hours", "Break minutes", "Net hours", "Away alerts", "Tracking lost", "Status", "Daily update"];
  const lines = rows.map((r) => [r.date, r.employee, r.location, r.check_in, r.check_out, r.hours, r.break_minutes, r.net_hours, r.away_count, r.tracking_lost ? "Yes" : "", r.status, r.daily_update]);
  await audit(user, "export", "attendance", null, { rows: lines.length, from: sp.get("from"), to: sp.get("to") });
  return new NextResponse("\uFEFF" + toCsv([header, ...lines]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="attendance-${sp.get("from") || "all"}-to-${sp.get("to") || "today"}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
