import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { isHr } from "@/lib/hrm";
import { expenseRows } from "@/lib/hrm-reports";
import { moduleLevel } from "@/lib/roles";

/** Expense claims as CSV, with the page's filters and visibility. */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (moduleLevel(user.role, "expenses") === "none") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const rows = expenseRows(user, isHr(user.role), { owner: sp.get("owner") || undefined, status: sp.get("status") || undefined }, 50_000);
  const header = ["Claim", "Date", "Employee", "Category", "Merchant", "Description", "Amount", "Currency", "Receipt", "Status", "Submitted"];
  const lines = rows.map((r) => [r.number, r.date, r.employee, r.category, r.merchant, r.description, r.amount, r.currency, r.no_receipt ? "No receipt" : r.receipt_file_id ? "Attached" : "", r.status, r.created_at]);
  await audit(user, "export", "expenses", null, { rows: lines.length });
  return new NextResponse("\uFEFF" + toCsv([header, ...lines]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="expenses-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
}
