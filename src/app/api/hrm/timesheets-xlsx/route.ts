import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { moduleLevel } from "@/lib/roles";
import { tsDays, tsFilter, tsLines, tsSummary } from "@/lib/timesheet-report";
import { xlsx } from "@/lib/xlsx";

/**
 * The timesheet report as an Excel workbook, with the page's filters and visibility:
 * By person (a column per day for up to 31 days), By project, and every entry.
 */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (moduleLevel(user.role, "timesheets") === "none") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const f = tsFilter(Object.fromEntries(req.nextUrl.searchParams));
  const lines = tsLines(user, f);
  const { people, projects, total } = tsSummary(lines);
  const days = tsDays(f);
  const perDay = days.length <= 31;

  const byPerson = [
    ["Person", ...(perDay ? days : []), "Total hours", "No. of receiving", "No. of outgoing"],
    ...people.map((p) => [p.name, ...(perDay ? days.map((d) => p.byDay[d] ?? null) : []), p.hours, p.receiving, p.outgoing]),
    ["Total", ...(perDay ? days.map((d) => Math.round(people.reduce((s, p) => s + (p.byDay[d] ?? 0), 0) * 100) / 100 || null) : []), total.hours, total.receiving, total.outgoing],
  ];
  const byProject = [
    ["Project", "Project owner", "People", "Total hours", "No. of receiving", "No. of outgoing"],
    ...projects.map((p) => [p.name, p.owner, p.people, p.hours, p.receiving, p.outgoing]),
  ];
  const entries = [
    ["Date", "Person", "Project", "Project owner", "Task", "Hours", "No. of receiving", "No. of outgoing", "Status"],
    ...lines.map((l) => [l.date, l.employee, l.project, l.project_owner, l.task, l.hours, l.receiving, l.outgoing, l.status]),
  ];
  const book = xlsx([
    { name: "By person", rows: byPerson, widths: [26, ...(perDay ? days.map(() => 11) : []), 12, 16, 16] },
    { name: "By project", rows: byProject, widths: [30, 22, 9, 12, 16, 16] },
    { name: "Entries", rows: entries, widths: [12, 24, 26, 22, 40, 8, 16, 16, 11] },
  ]);
  await audit(user, "export", "timesheet", null, { from: f.from, to: f.to, project: f.project ?? null, rows: lines.length });
  return new NextResponse(new Uint8Array(book), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="timesheet-report-${f.from}-to-${f.to}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
