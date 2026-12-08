import { notFound } from "next/navigation";
import { requireModule } from "@/lib/auth/dal";
import { get } from "@/lib/db";
import { canDecide } from "@/lib/hr-files";
import { isHr } from "@/lib/hrm";
import { inMyTeam } from "@/lib/records";
import { acknowledgeExpense, decideExpense, reimburseExpense, withdrawExpense } from "@/lib/actions/hrm2";
import { hrNow } from "@/lib/hrm";
import { FileInput } from "@/components/hrm/file-input";
import { str, type SP } from "@/lib/page-helpers";
import { dateTime } from "@/lib/format";
import { Badge, Button, Card, Input, Label, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { EXPENSE_TONE, PAYMENT_METHODS } from "@/lib/hrm-config";

export const metadata = { title: "Expense claim" };

export default async function ExpensePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireModule("expenses");
  const e = get<{ id: string; number: string | null; owner_id: string; employee: string; date: string; category: string; amount: number; currency: string; merchant: string | null;
    description: string; receipt_file_id: string | null; no_receipt: number; no_receipt_reason: string | null; status: string; decided: string | null; decided_at: string | null;
    reject_reason: string | null; reimbursed: string | null; reimbursed_at: string | null; created_at: string; mime: string | null;
    payment_file_id: string | null; payment_date: string | null; payment_method: string | null; payment_reference: string | null; pay_mime: string | null;
    received_at: string | null; receipt_issue: string | null; receipt_issue_at: string | null }>(
    `SELECT e.*, u.name employee, d.name decided, r.name reimbursed, f.mime, pf.mime pay_mime FROM hr_expenses e JOIN users u ON u.id = e.owner_id
       LEFT JOIN users d ON d.id = e.decided_by LEFT JOIN users r ON r.id = e.reimbursed_by LEFT JOIN hr_files f ON f.id = e.receipt_file_id
       LEFT JOIN hr_files pf ON pf.id = e.payment_file_id WHERE e.id = ?`, id);
  if (!e || !(e.owner_id === user.id || isHr(user.role) || inMyTeam(user, e.owner_id))) notFound();
  const approver = canDecide(user, e.owner_id);
  const amount = `${e.currency} ${e.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title={`${e.number ?? "Claim"}: ${amount}`} subtitle={<span className="flex items-center gap-2"><Badge tone={EXPENSE_TONE[e.status]}>{e.status}</Badge>{e.no_receipt ? <Badge tone="amber">No receipt</Badge> : null}{e.status === "Reimbursed" && (e.received_at ? <Badge tone="green">Received by employee</Badge> : e.receipt_issue ? <Badge tone="red">Not received yet</Badge> : e.payment_file_id ? <Badge tone="amber">Waiting for employee to confirm</Badge> : <Badge tone="amber">No payment proof</Badge>)}</span>}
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
      {e.status === "Reimbursed" && e.payment_file_id && (
        <Card title="Payment">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-xs text-ink-3">Paid on</dt><dd className="font-medium">{e.payment_date}</dd></div>
            <div><dt className="text-xs text-ink-3">Method</dt><dd className="font-medium">{e.payment_method}</dd></div>
            <div><dt className="text-xs text-ink-3">Reference</dt><dd className="font-medium">{e.payment_reference || "—"}</dd></div>
          </dl>
          <div className="mt-3">
            {e.pay_mime?.startsWith("image/")
              // eslint-disable-next-line @next/next/no-img-element
              ? <a href={`/api/hrm/file/${e.payment_file_id}`} target="_blank" rel="noreferrer"><img src={`/api/hrm/file/${e.payment_file_id}`} alt="Payment confirmation" className="max-h-72 rounded-md border border-line" /></a>
              : <a href={`/api/hrm/file/${e.payment_file_id}`} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">Open the payment confirmation (PDF)</a>}
          </div>
          <div className="mt-3">
            {e.received_at ? <Notice tone="green">{e.employee} confirmed they received the payment on {dateTime(e.received_at)}.</Notice>
              : e.receipt_issue ? <Notice tone="red">{e.employee} said on {dateTime(e.receipt_issue_at)} they haven&apos;t received it: {e.receipt_issue}</Notice>
              : <Notice tone="amber">Waiting for {e.owner_id === user.id ? "you" : e.employee} to confirm the money arrived.</Notice>}
          </div>
        </Card>
      )}
      {e.owner_id === user.id && e.status === "Reimbursed" && e.payment_file_id && !e.received_at && (
        <Card title="Did you receive the money?">
          <form className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" formAction={acknowledgeExpense.bind(null, id, true)}>Yes, I received it</Button>
            </div>
            <div><Label htmlFor="ack_note">Not received, or a different amount? Tell them what&apos;s wrong</Label><Textarea id="ack_note" name="note" rows={2} maxLength={500} /></div>
            <Button formAction={acknowledgeExpense.bind(null, id, false)}>I haven&apos;t received it</Button>
          </form>
        </Card>
      )}
      {approver && (e.status === "Approved" || (e.status === "Reimbursed" && !e.payment_file_id)) && (
        <Card title={e.status === "Approved" ? "Mark as reimbursed" : "Add payment proof"}>
          {e.status === "Reimbursed" && <p className="mb-3 text-sm text-ink-2">This claim was marked as reimbursed before payment proof was asked for. Add the proof so {e.employee} can confirm they received it.</p>}
          <form action={reimburseExpense.bind(null, id)} data-confirm-password={`Enter your password to record the payment of ${amount}.`} className="grid gap-3 sm:grid-cols-3">
            <div><Label htmlFor="pay_date" required>Paid on</Label><Input id="pay_date" name="payment_date" type="date" defaultValue={hrNow().day} max={hrNow().day} required /></div>
            <div><Label htmlFor="pay_method" required>How it was paid</Label>
              <Select id="pay_method" name="payment_method" defaultValue="Bank transfer" required>{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</Select></div>
            <div><Label htmlFor="pay_ref">Reference / transaction ID</Label><Input id="pay_ref" name="payment_reference" maxLength={120} /></div>
            <div className="sm:col-span-3"><Label htmlFor="pay_proof" required>Payment confirmation (screenshot or PDF of the transfer, up to 10 MB)</Label><FileInput id="pay_proof" name="payment_proof" required /></div>
            <div className="sm:col-span-3"><Button variant="primary" type="submit">{e.status === "Approved" ? `Mark ${amount} as reimbursed` : "Add payment proof"}</Button>
              <span className="ml-3 text-xs text-ink-3">{e.employee} will be asked to confirm they received it.</span></div>
          </form>
        </Card>
      )}
    </div>
  );
}
