import { requireModule } from "@/lib/auth/dal";
import { activeLocations } from "@/lib/hrm-assets";
import { ASSET_CATEGORIES, ASSET_PRIORITIES, ASSET_SCOPES, HRM } from "@/lib/hrm-config";
import { createAssetRequest } from "@/lib/actions/hrm3";
import { baseCurrency, listCurrencies } from "@/lib/settings";
import { str, type SP } from "@/lib/page-helpers";
import { Button, Card, Input, Label, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";

export const metadata = { title: "Request an asset" };

export default async function NewAssetRequest({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  await requireModule("assets");
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="Request an asset" subtitle={`Goes to your manager, who has ${HRM.assetApprovalDays} working days to decide.`}
        crumbs={[{ href: "/hrm", label: "Home" }, { href: "/asset-requests", label: "Asset requests" }]} />
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <Card>
        <form action={createAssetRequest} className="grid gap-4 sm:grid-cols-2">
          <div><Label htmlFor="category" required>Category</Label><Select id="category" name="category" required defaultValue=""><option value="" disabled>Choose…</option>{ASSET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></div>
          <div><Label htmlFor="item" required>Item</Label><Input id="item" name="item" required maxLength={150} placeholder="e.g. 24-inch monitor" /></div>
          <div className="sm:col-span-2"><Label htmlFor="reason" required>Reason</Label><Textarea id="reason" name="reason" rows={3} required minLength={5} placeholder="What you need it for" /></div>
          <div><Label htmlFor="priority" required>Priority</Label><Select id="priority" name="priority" defaultValue="Normal">{ASSET_PRIORITIES.map((c) => <option key={c}>{c}</option>)}</Select></div>
          <div><Label htmlFor="scope" required>Personal or team asset</Label><Select id="scope" name="scope" defaultValue="Personal">{ASSET_SCOPES.map((c) => <option key={c}>{c}</option>)}</Select></div>
          <div className="sm:col-span-2"><Label htmlFor="location_id">On-site location</Label><Select id="location_id" name="location_id" defaultValue=""><option value="">Not fixed to a site</option>{activeLocations().map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></div>
          <div className="sm:col-span-2"><Label htmlFor="sourcing" required>Where to buy it</Label><Input id="sourcing" name="sourcing" required minLength={3} maxLength={500} placeholder="Vendor, store or link" /></div>
          <div><Label htmlFor="est_amount">Estimated purchase amount</Label><Input id="est_amount" name="est_amount" type="number" step="0.01" min="0.01" inputMode="decimal" /></div>
          <div><Label htmlFor="currency">Currency</Label><Select id="currency" name="currency" defaultValue={baseCurrency().code}>{listCurrencies(true).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</Select></div>
          <div className="flex gap-2 sm:col-span-2"><Button variant="primary" type="submit">Send request</Button><LinkButton href="/asset-requests">Cancel</LinkButton></div>
        </form>
      </Card>
    </div>
  );
}
