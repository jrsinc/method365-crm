import Link from "@/components/link";
import { requireModule } from "@/lib/auth/dal";
import { assetManager, ticketRows } from "@/lib/hrm-assets";
import { SEVERITY_TONE, TICKET_STATUS_TONE } from "@/lib/hrm-config";
import { date } from "@/lib/format";
import { str, type SP } from "@/lib/page-helpers";
import { AssetTabs } from "@/components/hrm/asset-tabs";
import { Badge, Button, Card, Label, LinkButton, Notice, PageHeader, Select } from "@/components/ui";

export const metadata = { title: "Asset damage tickets" };

export default async function AssetTickets({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("assets");
  const manager = assetManager(user);
  const status = str(sp, "status");
  const open = !status && str(sp, "all") !== "1";
  const rows = ticketRows(user, { status: status || undefined, open });
  return (
    <div className="space-y-4">
      <PageHeader title="Damage tickets" subtitle="Problems reported with assets. To report one, open the asset under My assets and choose Report a problem."
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/assets", label: "Assets" }]} />
      <AssetTabs active="tickets" manager={manager} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <form className="flex flex-wrap items-end gap-3">
        <div><Label htmlFor="status">Status</Label><Select id="status" name="status" defaultValue={status}><option value="">Open and in progress</option>{Object.keys(TICKET_STATUS_TONE).map((s) => <option key={s}>{s}</option>)}</Select></div>
        <Button type="submit">Filter</Button><LinkButton href="/asset-tickets?all=1">Show all</LinkButton>
      </form>
      <Card pad={false}>
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[800px] text-sm">
            <thead className="sticky top-0 bg-surface"><tr className="border-b border-line text-left text-xs text-ink-2">
              {["Ticket", "Asset", "Raised by", "Problem", "Severity", "Status", "Updated"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                  <td className="px-3 py-2"><Link href={`/asset-tickets/${t.id}`} className="font-medium text-accent hover:underline">{t.number ?? "Ticket"}</Link><span className="block text-xs text-ink-3">{date(t.created_at)}</span></td>
                  <td className="px-3 py-2">{t.tag}<span className="block text-xs text-ink-3">{t.asset}</span></td>
                  <td className="px-3 py-2">{t.employee}</td>
                  <td className="px-3 py-2">{t.type}</td>
                  <td className="px-3 py-2"><Badge tone={SEVERITY_TONE[t.severity]}>{t.severity}</Badge></td>
                  <td className="px-3 py-2"><Badge tone={TICKET_STATUS_TONE[t.status]}>{t.status}</Badge></td>
                  <td className="px-3 py-2 tabular-nums">{date(t.updated_at)}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-ink-2">No tickets.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
