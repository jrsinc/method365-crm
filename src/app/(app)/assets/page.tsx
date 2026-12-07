import Link from "@/components/link";
import { requireModule } from "@/lib/auth/dal";
import { isHr } from "@/lib/hrm";
import { assetManager, assignablePeople, heldBy, inventoryRows } from "@/lib/hrm-assets";
import { ASSET_CATEGORIES, ASSET_STATUS_TONE, RECEIPT_TONE } from "@/lib/hrm-config";
import { date } from "@/lib/format";
import { str, type SP } from "@/lib/page-helpers";
import { AssetPhoto, AssetTabs } from "@/components/hrm/asset-tabs";
import { Badge, Button, Card, Input, KpiCard, Label, LinkButton, Notice, PageHeader, Select } from "@/components/ui";

export const metadata = { title: "Assets" };

export default async function Assets({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("assets");
  const manager = assetManager(user);
  const view = manager && ["inventory", "assigned"].includes(str(sp, "view")) ? str(sp, "view") as "inventory" | "assigned" : "mine";
  const notices = (
    <>
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
    </>
  );

  if (view === "mine") {
    const mine = heldBy(user.id);
    return (
      <div className="space-y-4">
        <PageHeader title="Assets" subtitle="Equipment you hold. Confirm each one when it arrives, and report any damage."
          crumbs={[{ href: "/hrm", label: "Home" }]} actions={<LinkButton variant="primary" href="/asset-requests/new">Request an asset</LinkButton>} />
        <AssetTabs active="mine" manager={manager} />
        {notices}
        {mine.some((a) => a.receipt !== "Received") && <Notice tone="amber">Some assets are waiting for you to confirm you&apos;ve received them.</Notice>}
        {mine.length === 0 ? <Card><p className="text-sm text-ink-2">You don&apos;t hold any assets. Need something? <Link href="/asset-requests/new" className="text-accent hover:underline">Request an asset</Link>.</p></Card> : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {mine.map((a) => (
              <Card key={a.id}>
                <div className="flex gap-3">
                  <AssetPhoto fileId={a.photo_file_id} alt={a.name} className="h-20 w-20 shrink-0" />
                  <div className="min-w-0">
                    <Link href={`/assets/${a.id}`} className="font-semibold text-accent hover:underline">{a.name}</Link>
                    <p className="text-xs text-ink-2">{a.tag} · {a.category}</p>
                    {/* The model number stays hidden until receipt is confirmed, so it's read off the asset, not copied from here. */}
                    {a.receipt === "Received" && <p className="text-xs text-ink-2">Model {a.model_number}{a.serial_number ? ` · S/N ${a.serial_number}` : ""}</p>}
                    <p className="mt-1 flex flex-wrap gap-1"><Badge tone={RECEIPT_TONE[a.receipt ?? ""] ?? "gray"}>{a.receipt ?? "Assigned"}</Badge><Badge tone={a.condition === "Damaged" ? "red" : "gray"}>{a.condition}</Badge></p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-ink-3">Since {date(a.assigned_at)}{a.location ? ` · ${a.location}` : ""} · {a.scope} asset</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {a.receipt !== "Received" && <LinkButton size="sm" variant="primary" href={`/assets/${a.id}#receive`}>Confirm receipt</LinkButton>}
                  <LinkButton size="sm" href={`/asset-tickets/new?asset=${a.id}`}>Report a problem</LinkButton>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  const q = str(sp, "q"), status = str(sp, "status"), category = str(sp, "category"), holder = str(sp, "holder");
  const all_ = inventoryRows(user, {});
  const rows = view === "assigned"
    ? inventoryRows(user, { status: "Assigned", holder: holder || undefined, q: q || undefined })
    : inventoryRows(user, { q: q || undefined, status: status || undefined, category: category || undefined });
  const count = (st: string) => all_.filter((a) => a.status === st).length;
  const qs = new URLSearchParams({ view, ...(q ? { q } : {}), ...(status ? { status } : {}), ...(category ? { category } : {}), ...(holder ? { holder } : {}) }).toString();
  const people = assignablePeople(user);
  return (
    <div className="space-y-4">
      <PageHeader title="Assets" subtitle={isHr(user.role) ? "The company's asset inventory." : "Unassigned assets, and those held by you and your team."}
        crumbs={[{ href: "/hrm", label: "Home" }]}
        actions={<div className="flex gap-2"><LinkButton href={`/api/hrm/assets-csv?${qs}`} prefetch={false}>Export CSV</LinkButton><LinkButton variant="primary" href="/assets/new">Add asset</LinkButton></div>} />
      <AssetTabs active={view} manager={manager} />
      {notices}
      {view === "inventory" && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiCard href="/assets?view=inventory&status=Available" label="Available" value={count("Available")} icon="box" tone="green" />
          <KpiCard href="/assets?view=inventory&status=Assigned" label="Assigned" value={count("Assigned")} icon="users" tone="blue" />
          <KpiCard href="/assets?view=inventory&status=In+repair" label="In repair" value={count("In repair")} icon="gear" tone="amber" />
          <KpiCard href="/assets?view=inventory&status=Retired" label="Retired" value={count("Retired")} icon="archive" tone="violet" />
        </div>
      )}
      <form className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="view" value={view} />
        <div><Label htmlFor="q">Search</Label><Input id="q" name="q" defaultValue={q} placeholder="Tag, name, model, serial, person" /></div>
        {view === "inventory" ? (
          <>
            <div><Label htmlFor="status">Status</Label><Select id="status" name="status" defaultValue={status}><option value="">All</option>{Object.keys(ASSET_STATUS_TONE).map((x) => <option key={x}>{x}</option>)}</Select></div>
            <div><Label htmlFor="category">Category</Label><Select id="category" name="category" defaultValue={category}><option value="">All</option>{ASSET_CATEGORIES.map((x) => <option key={x}>{x}</option>)}</Select></div>
          </>
        ) : (
          <div><Label htmlFor="holder">Employee</Label><Select id="holder" name="holder" defaultValue={holder}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
        )}
        <Button type="submit">Filter</Button><LinkButton href={`/assets?view=${view}`}>Reset</LinkButton>
      </form>
      <Card pad={false}>
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="sticky top-0 bg-surface"><tr className="border-b border-line text-left text-xs text-ink-2">
              {(view === "inventory"
                ? ["Tag", "Asset", "Category", "Model", "Serial", "Condition", "Location", "Status", "Held by"]
                : ["Employee", "Tag", "Asset", "Model", "Assigned", "Receipt", "Condition"]).map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((a) => view === "inventory" ? (
                <tr key={a.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                  <td className="px-3 py-2"><Link href={`/assets/${a.id}`} className="font-medium text-accent hover:underline">{a.tag}</Link></td>
                  <td className="px-3 py-2">{a.name}<span className="block text-xs text-ink-3">{a.scope} asset</span></td>
                  <td className="px-3 py-2">{a.category}</td>
                  <td className="px-3 py-2">{a.model_number}</td>
                  <td className="px-3 py-2 text-ink-2">{a.serial_number ?? "—"}</td>
                  <td className="px-3 py-2"><Badge tone={a.condition === "Damaged" ? "red" : "gray"}>{a.condition}</Badge></td>
                  <td className="px-3 py-2 text-ink-2">{a.location ?? "Not fixed to a site"}</td>
                  <td className="px-3 py-2"><Badge tone={ASSET_STATUS_TONE[a.status]}>{a.status}</Badge></td>
                  <td className="px-3 py-2">{a.holder ?? "—"}</td>
                </tr>
              ) : (
                <tr key={a.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                  <td className="px-3 py-2 font-medium">{a.holder}</td>
                  <td className="px-3 py-2"><Link href={`/assets/${a.id}`} className="text-accent hover:underline">{a.tag}</Link></td>
                  <td className="px-3 py-2">{a.name}</td>
                  <td className="px-3 py-2">{a.model_number}</td>
                  <td className="px-3 py-2 tabular-nums">{date(a.assigned_at)}</td>
                  <td className="px-3 py-2"><Badge tone={RECEIPT_TONE[a.receipt ?? ""] ?? "gray"}>{a.receipt ?? "—"}</Badge></td>
                  <td className="px-3 py-2"><Badge tone={a.condition === "Damaged" ? "red" : "gray"}>{a.condition}</Badge></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={9} className="px-3 py-8 text-center text-ink-2">No assets.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
