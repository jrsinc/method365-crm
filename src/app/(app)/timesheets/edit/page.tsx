import { redirect } from "next/navigation";
import { requireModule } from "@/lib/auth/dal";
import { all, get } from "@/lib/db";
import { hrNow } from "@/lib/hrm";
import { saveTimesheet } from "@/lib/actions/hrm2";
import { str, type SP } from "@/lib/page-helpers";
import { TimesheetRows } from "@/components/hrm/timesheet-rows";
import { Button, Card, Input, Label, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";

export const metadata = { title: "Timesheet" };

/** Fill in or change your timesheet for a day (until it's approved). */
export default async function EditTimesheet({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("timesheets");
  const { day } = hrNow();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(sp, "date")) ? str(sp, "date") : day;
  const t = get<{ id: string; status: string; notes: string | null; comment: string | null }>("SELECT id, status, notes, comment FROM hr_timesheets WHERE owner_id = ? AND date = ?", user.id, date);
  if (t?.status === "Approved") redirect(`/timesheets/${t.id}`);
  const rows = t ? all<{ project: string; task: string | null; hours: number }>("SELECT project, task, hours FROM hr_timesheet_rows WHERE timesheet_id = ? ORDER BY id", t.id) : [];
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title={`Timesheet for ${date}`} subtitle={t ? `Status: ${t.status}. Saving sends it for approval again.` : "Sent to your manager for approval."}
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/timesheets", label: "Timesheet" }]} />
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      {t?.status === "Rejected" && t.comment && <Notice tone="amber">Rejected: {t.comment}</Notice>}
      <Card>
        <form action={saveTimesheet} className="space-y-4">
          <div className="max-w-48"><Label htmlFor="date">Date</Label><Input id="date" name="date" type="date" max={day} defaultValue={date} required /></div>
          <TimesheetRows initial={rows} />
          <div><Label htmlFor="notes">Notes</Label><Textarea id="notes" name="notes" rows={3} defaultValue={t?.notes ?? ""} /></div>
          <div className="flex gap-2"><Button variant="primary" type="submit">{t ? "Resubmit" : "Submit"}</Button><LinkButton href="/timesheets">Cancel</LinkButton></div>
        </form>
      </Card>
    </div>
  );
}
