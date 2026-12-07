import { notFound } from "next/navigation";
import Link from "@/components/link";
import { requireModule } from "@/lib/auth/dal";
import { all, get } from "@/lib/db";
import { isHr } from "@/lib/hrm";
import { canDecideFor } from "@/lib/hrm-assets";
import { ASSET_CONDITIONS, SEVERITY_TONE, TICKET_STATUS_TONE } from "@/lib/hrm-config";
import { inMyTeam } from "@/lib/records";
import { updateTicket } from "@/lib/actions/hrm3";
import { dateTime } from "@/lib/format";
import { str, type SP } from "@/lib/page-helpers";
import { Badge, Button, Card, Label, Notice, PageHeader, Select, Textarea } from "@/components/ui";

export const metadata = { title: "Asset damage ticket" };

export default async function TicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireModule("assets");
  const t = get<{ id: string; number: string | null; asset_id: string; tag: string; asset: string; model_number: string; condition: string; owner_id: string; employee: string;
    type: string; severity: string; description: string; photo_file_id: string | null; mime: string | null; status: string; resolution: string | null; updated: string | null;
    created_at: string; updated_at: string }>(
    `SELECT t.*, a.tag, a.name asset, a.model_number, a.condition, u.name employee, b.name updated, f.mime FROM hr_asset_tickets t JOIN hr_assets a ON a.id = t.asset_id
       JOIN users u ON u.id = t.owner_id LEFT JOIN users b ON b.id = t.updated_by LEFT JOIN hr_files f ON f.id = t.photo_file_id WHERE t.id = ?`, id);
  if (!t || !(t.owner_id === user.id || isHr(user.role) || inMyTeam(user, t.owner_id))) notFound();
  const canUpdate = isHr(user.role) || canDecideFor(user, t.owner_id);
  const log = all<{ action: string; detail: string | null; created_at: string; name: string | null }>(
    `SELECT a.action, a.detail, a.created_at, u.name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.entity = 'asset-ticket' AND a.entity_id = ? ORDER BY a.id`, id);
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title={`${t.number ?? "Ticket"}: ${t.type}`}
        subtitle={<span className="flex flex-wrap gap-2"><Badge tone={TICKET_STATUS_TONE[t.status]}>{t.status}</Badge><Badge tone={SEVERITY_TONE[t.severity]}>{t.severity} severity</Badge></span>}
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/asset-tickets", label: "Damage tickets" }]} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <Card>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-ink-3">Asset</dt><dd className="font-medium"><Link href={`/assets/${t.asset_id}`} className="text-accent hover:underline">{t.tag}</Link> · {t.asset}</dd></div>
          <div><dt className="text-xs text-ink-3">Asset condition now</dt><dd className="font-medium">{t.condition}</dd></div>
          <div><dt className="text-xs text-ink-3">Raised by</dt><dd className="font-medium">{t.employee}</dd></div>
          <div><dt className="text-xs text-ink-3">Raised</dt><dd className="font-medium">{dateTime(t.created_at)}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-ink-3">Description</dt><dd className="whitespace-pre-line">{t.description}</dd></div>
          {t.resolution && <div className="sm:col-span-2"><dt className="text-xs text-ink-3">Resolution / latest note</dt><dd className="whitespace-pre-line">{t.resolution}</dd></div>}
        </dl>
        {t.photo_file_id && (t.mime?.startsWith("image/")
          // eslint-disable-next-line @next/next/no-img-element
          ? <a href={`/api/hrm/file/${t.photo_file_id}`} target="_blank" rel="noreferrer"><img src={`/api/hrm/file/${t.photo_file_id}`} alt="Photo of the problem" className="mt-3 max-h-80 rounded-md border border-line" /></a>
          : <a href={`/api/hrm/file/${t.photo_file_id}`} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm text-accent hover:underline">Open the attachment</a>)}
      </Card>
      {canUpdate && (
        <Card title="Update">
          <form action={updateTicket.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
            <div><Label htmlFor="status" required>Status</Label><Select id="status" name="status" defaultValue={t.status === "Open" ? "In progress" : t.status}>{["Open", "In progress", "Resolved", "Closed"].map((s) => <option key={s}>{s}</option>)}</Select></div>
            <div><Label htmlFor="condition">Set the asset&apos;s condition</Label><Select id="condition" name="condition" defaultValue=""><option value="">Leave as {t.condition}</option>{ASSET_CONDITIONS.map((c) => <option key={c}>{c}</option>)}</Select></div>
            <div className="sm:col-span-2"><Label htmlFor="resolution">Note (needed to resolve)</Label><Textarea id="resolution" name="resolution" rows={3} /></div>
            <div className="sm:col-span-2"><Button variant="primary" type="submit">Save</Button></div>
          </form>
        </Card>
      )}
      <Card title="History">
        <ul className="space-y-1 text-sm">
          {log.map((l, i) => {
            let d: Record<string, unknown> = {};
            try { d = JSON.parse(l.detail ?? "{}"); } catch { /* not JSON */ }
            return <li key={i}><span className="text-ink-3">{dateTime(l.created_at)}</span> · {l.name ?? "System"}: {l.action === "asset_ticket.raise" ? "raised the ticket" : `${String(d.from ?? "")} → ${String(d.to ?? "")}${d.note ? ` · ${String(d.note)}` : ""}${d.condition ? ` · condition ${String(d.condition)}` : ""}`}</li>;
          })}
        </ul>
      </Card>
    </div>
  );
}
