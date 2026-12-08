import { requireModule } from "@/lib/auth/dal";
import { dateTime } from "@/lib/format";
import { hrNow } from "@/lib/hrm";
import { days, leavePolicy, paidAllowance } from "@/lib/leave-policy";
import { updateLeavePolicy } from "@/lib/actions/leave-policy";
import { str, type SP } from "@/lib/page-helpers";
import { Button, Card, Input, Label, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";

export const metadata = { title: "Leave policy" };

/** The company leave policy: everyone can read it; a Super Admin writes it and sets the default yearly leave. */
export default async function LeavePolicyPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("leave-requests");
  const p = leavePolicy();
  const admin = user.role === "SUPER_ADMIN";
  const mine = paidAllowance(user.id, hrNow().day);
  const example = p.paidPerYear;
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader title="Leave policy" subtitle={p.updatedAt ? `Last changed ${dateTime(p.updatedAt)}${p.updatedBy ? ` by ${p.updatedBy}` : ""}.` : "The company's rules for paid and sick leave."}
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/leave-requests", label: "Leave" }]}
        actions={<LinkButton href="/leave-requests">Back to leave</LinkButton>} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line bg-surface p-4"><p className="text-xs text-ink-3">Paid leave a year (company default)</p><p className="text-2xl font-semibold tabular-nums">{days(p.paidPerYear)}</p></div>
        <div className="rounded-lg border border-line bg-surface p-4"><p className="text-xs text-ink-3">How it&apos;s given</p><p className="text-lg font-semibold">{p.monthly ? `${days(p.paidPerYear / 12)} after each full month` : "All of it from 1 January"}</p></div>
        <div className="rounded-lg border border-line bg-surface p-4"><p className="text-xs text-ink-3">Sick leave a year (company default)</p><p className="text-2xl font-semibold tabular-nums">{days(p.sickPerYear)}</p></div>
      </div>
      <p className="text-sm text-ink-2">
        You: {days(mine.yearly)} paid days a year{mine.yearly !== p.paidPerYear ? " (set on your employee record)" : ""}
        {mine.monthly ? `, ${days(mine.earned)} built up so far (${mine.months} full month${mine.months === 1 ? "" : "s"} since ${mine.from}).` : "."}
      </p>

      <Card title="Company leave policy">
        {p.text ? <div className="whitespace-pre-line text-sm leading-6">{p.text}</div> : <p className="text-sm text-ink-3">No policy text has been added yet.</p>}
      </Card>

      {admin && (
        <Card title="Edit the policy (Super Admin)">
          <form action={updateLeavePolicy} data-confirm-password="Enter your password to change the company leave policy." className="space-y-4">
            <div>
              <Label htmlFor="policy">Policy text</Label>
              <Textarea id="policy" name="policy" rows={12} defaultValue={p.text} maxLength={20000}
                placeholder={"e.g.\n• Paid leave: 10 days a year, earned monthly.\n• Apply at least 7 days in advance; your manager approves it.\n• Unused leave doesn't carry over to the next year."} />
              <p className="mt-1 text-xs text-ink-3">Shown at the top of the leave pages for everyone. New lines are kept.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><Label htmlFor="paid_per_year" required>Paid leave per year (days)</Label><Input id="paid_per_year" name="paid_per_year" type="number" min={0} max={365} step="0.5" defaultValue={String(p.paidPerYear)} required /></div>
              <div><Label htmlFor="sick_per_year" required>Sick leave per year (days)</Label><Input id="sick_per_year" name="sick_per_year" type="number" min={0} max={365} step="0.5" defaultValue={String(p.sickPerYear)} required /></div>
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="monthly" defaultChecked={p.monthly} className="mt-1" />
              <span>Paid leave builds up month by month. With {days(example)} a year, each full month adds {days(example / 12)} day{example / 12 === 1 ? "" : "s"}, counted from 1 January (or the joining date for people who joined this year). Untick to give the whole year&apos;s leave from 1 January.</span>
            </label>
            <p className="text-xs text-ink-3">These are the company defaults. A different number on someone&apos;s employee record (Paid leave per year) still applies to that person; leave it blank there to use the default.</p>
            <Button variant="primary" type="submit">Save policy</Button>
          </form>
        </Card>
      )}
    </div>
  );
}
