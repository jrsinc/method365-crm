import { notFound } from "next/navigation";
import Link from "@/components/link";
import { requireModule } from "@/lib/auth/dal";
import { get } from "@/lib/db";
import { isHr } from "@/lib/hrm";
import { canDecideFor, inventoryRows } from "@/lib/hrm-assets";
import { ASSET_REQUEST_TONE } from "@/lib/hrm-config";
import { inMyTeam } from "@/lib/records";
import { decideAssetRequest, fulfilAssetRequest, withdrawAssetRequest } from "@/lib/actions/hrm3";
import { date, dateTime } from "@/lib/format";
import { str, type SP } from "@/lib/page-helpers";
import { Badge, Button, Card, Label, Notice, PageHeader, Select, Textarea } from "@/components/ui";

export const metadata = { title: "Asset request" };

export default async function AssetRequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireModule("assets");
  const r = get<{ id: string; number: string | null; owner_id: string; employee: string; category: string; item: string; reason: string; priority: string; scope: string;
    location: string | null; sourcing: string; est_amount: number | null; currency: string | null; status: string; due_at: string; escalated_at: string | null;
    decided: string | null; decided_at: string | null; decision_note: string | null; asset_id: string | null; tag: string | null; created_at: string }>(
    `SELECT r.*, u.name employee, l.name location, d.name decided, a.tag FROM hr_asset_requests r JOIN users u ON u.id = r.owner_id
       LEFT JOIN hr_locations l ON l.id = r.location_id LEFT JOIN users d ON d.id = r.decided_by LEFT JOIN hr_assets a ON a.id = r.asset_id WHERE r.id = ?`, id);
  if (!r || !(r.owner_id === user.id || isHr(user.role) || inMyTeam(user, r.owner_id))) notFound();
  const approver = canDecideFor(user, r.owner_id);
  // Available assets of the same category first, then the rest.
  const available = approver && (r.status === "Pending" || r.status === "Approved")
    ? inventoryRows(user, { status: "Available" }).sort((x, y) => Number(y.category === r.category) - Number(x.category === r.category)) : [];
  const assetOptions = available.map((a) => <option key={a.id} value={a.id}>{a.tag} · {a.name} ({a.category}, model {a.model_number})</option>);
  const facts: [string, string][] = [
    ["Employee", r.employee], ["Category", r.category], ["Priority", r.priority], ["Personal or team", `${r.scope} asset`],
    ["Location", r.location ?? "Not fixed to a site"], ["Estimated amount", r.est_amount != null ? `${r.currency} ${r.est_amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"],
    ["Requested", dateTime(r.created_at)], ["Decision due", dateTime(r.due_at)],
  ];
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title={`${r.number ?? "Request"}: ${r.item}`}
        subtitle={<span className="flex flex-wrap gap-2"><Badge tone={ASSET_REQUEST_TONE[r.status]}>{r.status}</Badge>{r.escalated_at ? <Badge tone="red">Escalated</Badge> : r.status === "Pending" ? <span className="text-xs text-ink-2">Due {date(r.due_at)}</span> : null}</span>}
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/asset-requests", label: "Asset requests" }]} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      {r.escalated_at && r.status === "Pending" && <Notice tone="red">Escalated on {dateTime(r.escalated_at)}: no decision within the time allowed. The management team has been told.</Notice>}
      <Card>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {facts.map(([k, v]) => <div key={k}><dt className="text-xs text-ink-3">{k}</dt><dd className="font-medium">{v}</dd></div>)}
          <div className="sm:col-span-2"><dt className="text-xs text-ink-3">Reason</dt><dd className="whitespace-pre-line">{r.reason}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-ink-3">Where to buy it</dt><dd className="break-words">{/^https?:\/\//i.test(r.sourcing) ? <a href={r.sourcing} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">{r.sourcing}</a> : r.sourcing}</dd></div>
        </dl>
      </Card>
      {r.decided && (
        <Card>
          <p className="text-sm">{r.status === "Rejected" ? "Rejected" : "Approved"} by <b>{r.decided}</b> on {dateTime(r.decided_at)}{r.decision_note ? `: ${r.decision_note}` : ""}</p>
          {r.asset_id && <p className="mt-1 text-sm">Assigned: <Link href={`/assets/${r.asset_id}`} className="text-accent hover:underline">{r.tag}</Link></p>}
        </Card>
      )}
      {r.owner_id === user.id && r.status === "Pending" && <form action={withdrawAssetRequest.bind(null, id)}><Button type="submit">Withdraw this request</Button></form>}
      {approver && r.status === "Pending" && (
        <Card title="Your decision">
          <form className="space-y-3">
            <div><Label htmlFor="asset_id">Assign from inventory now (optional)</Label>
              <Select id="asset_id" name="asset_id" defaultValue=""><option value="">Approve now, assign later</option>{assetOptions}</Select>
              {!available.length && <p className="mt-1 text-xs text-ink-3">No available assets right now. Approve, then assign once it&apos;s bought.</p>}</div>
            <div><Label htmlFor="note">Note (needed to reject)</Label><Textarea id="note" name="note" rows={2} /></div>
            <div className="flex gap-2">
              <Button variant="primary" formAction={decideAssetRequest.bind(null, id, "Approved")}>Approve</Button>
              <Button formAction={decideAssetRequest.bind(null, id, "Rejected")}>Reject</Button>
            </div>
          </form>
        </Card>
      )}
      {approver && r.status === "Approved" && (
        <Card title="Assign an asset">
          {available.length ? (
            <form action={fulfilAssetRequest.bind(null, id)} className="flex flex-wrap items-end gap-3">
              <div className="min-w-72 flex-1"><Label htmlFor="fa" required>Asset</Label><Select id="fa" name="asset_id" required defaultValue=""><option value="" disabled>Choose…</option>{assetOptions}</Select></div>
              <Button variant="primary" type="submit">Assign</Button>
            </form>
          ) : <p className="text-sm text-ink-2">No available assets. <Link href="/assets/new" className="text-accent hover:underline">Add it to the inventory</Link> once it&apos;s bought, then assign it here.</p>}
        </Card>
      )}
    </div>
  );
}
