import { redirect } from "next/navigation";
import { requireModule } from "@/lib/auth/dal";
import { get } from "@/lib/db";
import { TICKET_SEVERITIES, TICKET_TYPES } from "@/lib/hrm-config";
import { createTicket } from "@/lib/actions/hrm3";
import { str, type SP } from "@/lib/page-helpers";
import { FileInput } from "@/components/hrm/file-input";
import { Button, Card, Label, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";

export const metadata = { title: "Report a problem with an asset" };

export default async function NewTicket({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("assets");
  const assetId = str(sp, "asset");
  const a = get<{ id: string; tag: string; name: string }>("SELECT id, tag, name FROM hr_assets WHERE id = ? AND holder_id = ? AND status = 'Assigned'", assetId, user.id);
  if (!a) redirect("/assets?msg=" + encodeURIComponent("Choose an asset you hold, then Report a problem."));
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="Report a problem" subtitle={`${a.tag} · ${a.name}. Your manager is told, and the asset is marked as damaged.`}
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/assets", label: "Assets" }, { href: `/assets/${a.id}`, label: a.tag }]} />
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <Card>
        <form action={createTicket} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="asset_id" value={a.id} />
          <div><Label htmlFor="type" required>What&apos;s wrong</Label><Select id="type" name="type" required defaultValue=""><option value="" disabled>Choose…</option>{TICKET_TYPES.map((t) => <option key={t}>{t}</option>)}</Select></div>
          <div><Label htmlFor="severity" required>Severity</Label><Select id="severity" name="severity" defaultValue="Medium">{TICKET_SEVERITIES.map((t) => <option key={t}>{t}</option>)}</Select></div>
          <div className="sm:col-span-2"><Label htmlFor="description" required>Description</Label><Textarea id="description" name="description" rows={4} required minLength={5} placeholder="What happened, and when" /></div>
          <div className="sm:col-span-2"><Label htmlFor="photo">Photo (optional)</Label><FileInput name="photo" id="photo" capture /></div>
          <div className="flex gap-2 sm:col-span-2"><Button variant="primary" type="submit">Raise ticket</Button><LinkButton href={`/assets/${a.id}`}>Cancel</LinkButton></div>
        </form>
      </Card>
    </div>
  );
}
