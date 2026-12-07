import { notFound } from "next/navigation";
import { requireModule } from "@/lib/auth/dal";
import { get } from "@/lib/db";
import { canDecide } from "@/lib/hr-files";
import { isHr } from "@/lib/hrm";
import { inMyTeam } from "@/lib/records";
import { decideExpense, reimburseExpense, withdrawExpense } from "@/lib/actions/hrm2";
import { str, type SP } from "@/lib/page-helpers";
import { dateTime } from "@/lib/format";
import { Badge, Button, Card, Label, Notice, PageHeader, Textarea } from "@/components/ui";
import { EXPENSE_TONE } from "@/lib/hrm-config";

export const metadata = { title: "Expense claim" };

export default async function ExpensePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireModule("expenses");
  const e = get<{ id: string; number: string | null; owner_id: string; employee: string; date: string; category: string; amount: number; currency: string; merchant: string | null;
    description: string; receipt_file_id: string | null; no_receipt: number; no_receipt_reason: string | null; status: string; decided: string | null; decided_at: string | null;
    reject_reason: string | null; reimbursed: string | null; reimbursed_at: string | null; created_at: string; mime: string | null }>(
    `SELECT e.*, u.name employee, d.name decided, r.name reimbursed, f.mime FROM hr_expenses e JOIN users u ON u.id = e.owner_id
       LEFT JOIN users d ON d.id = e.decided_by LEFT JOIN users r ON r.id = e.reimbursed_by LEFT JOIN hr_files f ON f.id = e.receipt_file_id WHERE e.id = ?`, id);
  if (!e || !(e.owner_id === user.id || isHr(user.role) || inMyTeam(user, e.owner_id))) notFound();
  const approver = canDecide(user, e.owner_id);
  const amount = `${e.currency} ${e.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title={`${e.number ?? "Claim"}: ${amount}`} subtitle={<span className="flex items-center gap-2"><Badge tone={EXPENSE_TONE[e.status]}>{e.status}</Badge>{e.no_receipt ? <Badge tone="amber">No receipt</Badge> : null}</span>}
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/expenses", label: "Expenses" }]} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <Card>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {[["Employee", e.employee], ["Date", e.date], ["Category", e.category], ["Amount", amount], ["Merchant", e.merchant ?? "—"], ["Submitted", dateTime(e.created_at)]].map(([k, v]) => (
            <div key={k}><dt className="text-xs text-ink-3">{k}</dt><dd className="font-medium">{v}</dd></div>))}
          <div className="sm:col-span-2"><dt className="text-xs text-ink-3">Description</dt><dd className="whitespace-pre-line">{e.description}</dd></div>
        </dl>
      </Card>
      <Card title="Receipt">
        {e.no_receipt ? <Notice tone="amber">No receipt. Reason: {e.no_receipt_reason}</Notice>
          : e.receipt_file_id ? (e.mime?.startsWith("image/")
            // eslint-disable-next-line @next/next/no-img-element
            ? <a href={`/api/hrm/file/${e.receipt_file_id}`} target="_blank" rel="noreferrer"><img src={`/api/hrm/file/${e.receipt_file_id}`} alt="Receipt" className="max-h-96 rounded-md border border-line" /></a>
            : <a href={`/api/hrm/file/${e.receipt_file_id}`} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">Open the receipt (PDF)</a>)
          : <p className="text-sm text-ink-2">—</p>}
      </Card>
      {(e.decided || e.reimbursed) && (
        <Card>
          {e.decided && <p className="text-sm">{e.status === "Rejected" ? "Rejected" : "Approved"} by <b>{e.decided}</b> on {dateTime(e.decided_at)}{e.reject_reason ? `: ${e.reject_reason}` : ""}</p>}
          {e.reimbursed && <p className="mt-1 text-sm">Reimbursed by <b>{e.reimbursed}</b> on {dateTime(e.reimbursed_at)}</p>}
        </Card>
      )}
      {e.owner_id === user.id && e.status === "Submitted" && (
        <form action={withdrawExpense.bind(null, id)}><Button type="submit">Withdraw this claim</Button></form>
      )}
      {e.owner_id === user.id && e.status === "Submitted" && !approver && <p className="text-xs text-ink-3">Your manager or HR approves it; you can&apos;t approve your own claim.</p>}
      {approver && e.status === "Submitted" && (
        <Card title="Your decision">
          <form className="space-y-3">
            <div><Label htmlFor="reason">Reason (needed to reject)</Label><Textarea id="reason" name="reason" rows={2} /></div>
            <div className="flex gap-2">
              <Button variant="primary" formAction={decideExpense.bind(null, id, "Approved")}>Approve</Button>
              <Button formAction={decideExpense.bind(null, id, "Rejected")}>Reject</Button>
            </div>
          </form>
        </Card>
      )}
      {approver && e.status === "Approved" && (
        <form action={reimburseExpense.bind(null, id)}><Button variant="primary" type="submit">Mark as reimbursed</Button></form>
      )}
    </div>
  );
}
