import Link from "@/components/link";
import { requireModule } from "@/lib/auth/dal";
import { assetManager, assignablePeople, requestRows } from "@/lib/hrm-assets";
import { ASSET_REQUEST_TONE, HRM } from "@/lib/hrm-config";
import { date, dateTime } from "@/lib/format";
import { str, type SP } from "@/lib/page-helpers";
import { AssetTabs } from "@/components/hrm/asset-tabs";
import { Badge, Button, Card, Label, LinkButton, Notice, PageHeader, Select } from "@/components/ui";

export const metadata = { title: "Asset requests" };

/** The due date, or "Escalated" once it has passed without a decision. */
function DueBadge({ status, due, escalated }: { status: string; due: string; escalated: string | null }) {
  if (status !== "Pending") return <span className="text-ink-3">—</span>;
  if (escalated) return <Badge tone="red">Escalated</Badge>;
  return <span className="tabular-nums" title={dateTime(due)}>Due {date(due)}</span>;
}

export default async function AssetRequests({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("assets");
  const manager = assetManager(user);
  const owner = str(sp, "owner"), status = str(sp, "status");
  const rows = requestRows(user, { owner: owner || undefined, status: status || undefined });
  const people = manager ? assignablePeople(user) : [];
  return (
    <div className="space-y-4">
      <PageHeader title="Asset requests" subtitle={`Managers decide within ${HRM.assetApprovalDays} working days; after that the request is escalated to the management team.`}
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/assets", label: "Assets" }]} actions={<LinkButton variant="primary" href="/asset-requests/new">Request an asset</LinkButton>} />
      <AssetTabs active="requests" manager={manager} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <form className="flex flex-wrap items-end gap-3">
        {people.length > 1 && <div><Label htmlFor="owner">Employee</Label><Select id="owner" name="owner" defaultValue={owner}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>}
        <div><Label htmlFor="status">Status</Label><Select id="status" name="status" defaultValue={status}><option value="">All</option>{Object.keys(ASSET_REQUEST_TONE).map((s) => <option key={s}>{s}</option>)}</Select></div>
        <Button type="submit">Filter</Button><LinkButton href="/asset-requests">Reset</LinkButton>
      </form>
      <Card pad={false}>
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="sticky top-0 bg-surface"><tr className="border-b border-line text-left text-xs text-ink-2">
              {["Request", "Employee", "Item", "Category", "Priority", "Estimate", "Status", "Due"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                  <td className="px-3 py-2"><Link href={`/asset-requests/${r.id}`} className="font-medium text-accent hover:underline">{r.number ?? "Request"}</Link><span className="block text-xs text-ink-3">{date(r.created_at)}</span></td>
                  <td className="px-3 py-2">{r.employee}</td>
                  <td className="px-3 py-2">{r.item}<span className="block text-xs text-ink-3">{r.scope} asset{r.asset_tag ? ` · ${r.asset_tag}` : ""}</span></td>
                  <td className="px-3 py-2">{r.category}</td>
                  <td className="px-3 py-2"><Badge tone={r.priority === "Urgent" ? "red" : r.priority === "High" ? "amber" : "gray"}>{r.priority}</Badge></td>
                  <td className="px-3 py-2 tabular-nums">{r.est_amount != null ? `${r.currency} ${r.est_amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}` : "—"}</td>
                  <td className="px-3 py-2"><Badge tone={ASSET_REQUEST_TONE[r.status]}>{r.status}</Badge></td>
                  <td className="px-3 py-2"><DueBadge status={r.status} due={r.due_at} escalated={r.escalated_at} /></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-ink-2">No requests.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
