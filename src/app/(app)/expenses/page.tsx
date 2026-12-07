import Link from "@/components/link";
import { requireModule } from "@/lib/auth/dal";
import { all } from "@/lib/db";
import { isHr } from "@/lib/hrm";
import { EXPENSE_TONE } from "@/lib/hrm-config";
import { expenseRows } from "@/lib/hrm-reports";
import { TEAM_SQL } from "@/lib/records";
import { str, type SP } from "@/lib/page-helpers";
import { Badge, Button, Card, KpiCard, Label, LinkButton, Notice, PageHeader, Select } from "@/components/ui";

export const metadata = { title: "Expenses" };
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Totals by currency, e.g. "USD 120.00 · INR 4,500.00". */
function sums(rows: { amount: number; currency: string }[]) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.currency, (m.get(r.currency) ?? 0) + r.amount);
  return [...m].map(([c, v]) => `${c} ${money(v)}`).join(" · ") || "—";
}

export default async function Expenses({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("expenses");
  const hr = isHr(user.role);
  const people = hr
    ? all<{ id: string; name: string }>("SELECT id, name FROM users WHERE active = 1 AND is_system = 0 ORDER BY name")
    : all<{ id: string; name: string }>(`SELECT id, name FROM users WHERE id = ? OR id IN (${TEAM_SQL}) ORDER BY name`, user.id, user.id);
  const owner = str(sp, "owner"), status = str(sp, "status");
  const all_ = expenseRows(user, hr, { owner: owner || undefined });
  const rows = status ? all_.filter((r) => r.status === status) : all_;
  const by = (s: string) => all_.filter((r) => r.status === s);
  const qs = new URLSearchParams({ ...(owner ? { owner } : {}), ...(status ? { status } : {}) }).toString();
  return (
    <div className="space-y-4">
      <PageHeader title="Expenses" subtitle={hr ? "Everyone's claims." : people.length > 1 ? "Your claims and your team's." : "Your expense claims."} crumbs={[{ href: "/hrm", label: "Home" }]}
        actions={<div className="flex gap-2"><LinkButton href={`/api/hrm/expenses-csv${qs ? `?${qs}` : ""}`} prefetch={false}>Export CSV</LinkButton><LinkButton variant="primary" href="/expenses/new">New claim</LinkButton></div>} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard href="/expenses?status=Submitted" label="Waiting for approval" value={by("Submitted").length} hint={sums(by("Submitted"))} icon="clock" tone="blue" />
        <KpiCard href="/expenses?status=Approved" label="Approved, not yet paid" value={by("Approved").length} hint={sums(by("Approved"))} icon="stamp" tone="amber" />
        <KpiCard href="/expenses?status=Reimbursed" label="Reimbursed" value={by("Reimbursed").length} hint={sums(by("Reimbursed"))} icon="check" tone="green" />
      </div>
      <form className="flex flex-wrap items-end gap-3">
        {people.length > 1 && <div><Label htmlFor="owner">Employee</Label><Select id="owner" name="owner" defaultValue={owner}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>}
        <div><Label htmlFor="status">Status</Label><Select id="status" name="status" defaultValue={status}><option value="">All</option>{Object.keys(EXPENSE_TONE).map((s) => <option key={s}>{s}</option>)}</Select></div>
        <Button type="submit">Filter</Button><LinkButton href="/expenses">Reset</LinkButton>
      </form>
      <Card pad={false}>
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="sticky top-0 bg-surface"><tr className="border-b border-line text-left text-xs text-ink-2">
              {["Claim", "Date", "Employee", "Category", "Merchant", "Amount", "Receipt", "Status"].map((h) => <th key={h} className={`px-3 py-2 font-medium ${h === "Amount" ? "text-right" : ""}`}>{h}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                  <td className="px-3 py-2"><Link href={`/expenses/${r.id}`} className="font-medium text-accent hover:underline">{r.number ?? "Claim"}</Link></td>
                  <td className="px-3 py-2 tabular-nums">{r.date}</td>
                  <td className="px-3 py-2">{r.employee}</td>
                  <td className="px-3 py-2">{r.category}</td>
                  <td className="px-3 py-2 text-ink-2">{r.merchant ?? "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.currency} {money(r.amount)}</td>
                  <td className="px-3 py-2">{r.no_receipt ? <Badge tone="amber">No receipt</Badge> : r.receipt_file_id ? <a href={`/api/hrm/file/${r.receipt_file_id}`} target="_blank" rel="noreferrer" className="text-accent hover:underline">View</a> : "—"}</td>
                  <td className="px-3 py-2"><Badge tone={EXPENSE_TONE[r.status]}>{r.status}</Badge></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-ink-2">No claims.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
