import { ASSET_CATEGORIES, ASSET_CONDITIONS, ASSET_SCOPES } from "@/lib/hrm-config";
import { FileInput } from "@/components/hrm/file-input";
import { Button, Input, Label, LinkButton, Select, Textarea } from "@/components/ui";

type V = {
  tag?: string; name?: string; category?: string; model_number?: string; serial_number?: string | null; purchase_date?: string | null;
  cost?: number | null; currency?: string | null; condition?: string; scope?: string; location_id?: string | null; status?: string; notes?: string | null;
};

/** Add or edit an asset in the inventory. */
export function AssetForm({ action, v = {}, locations, currencies, baseCurrency, today, cancel }: {
  action: (fd: FormData) => Promise<void>; v?: V; locations: { id: string; name: string }[];
  currencies: { code: string; name: string }[]; baseCurrency: string; today: string; cancel: string;
}) {
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2"><Label htmlFor="name" required>Asset name</Label><Input id="name" name="name" defaultValue={v.name} required maxLength={120} placeholder="e.g. Dell Latitude 5440" /></div>
      <div><Label htmlFor="category" required>Category</Label><Select id="category" name="category" defaultValue={v.category ?? ""} required><option value="" disabled>Choose…</option>{ASSET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></div>
      <div><Label htmlFor="tag">Asset tag</Label><Input id="tag" name="tag" defaultValue={v.tag} maxLength={40} placeholder="Given automatically, e.g. AST-00001" /></div>
      <div><Label htmlFor="model_number" required>Model number</Label><Input id="model_number" name="model_number" defaultValue={v.model_number} required maxLength={80} placeholder="As printed on the label" /></div>
      <div><Label htmlFor="serial_number">Serial number</Label><Input id="serial_number" name="serial_number" defaultValue={v.serial_number ?? ""} maxLength={80} /></div>
      <div><Label htmlFor="purchase_date">Purchase date</Label><Input id="purchase_date" name="purchase_date" type="date" max={today} defaultValue={v.purchase_date ?? ""} /></div>
      <div className="grid grid-cols-[1fr_8rem] gap-2">
        <div><Label htmlFor="cost">Cost</Label><Input id="cost" name="cost" type="number" step="0.01" min="0" inputMode="decimal" defaultValue={v.cost ?? ""} /></div>
        <div><Label htmlFor="currency">Currency</Label><Select id="currency" name="currency" defaultValue={v.currency ?? baseCurrency}>{currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}</Select></div>
      </div>
      <div><Label htmlFor="condition" required>Condition</Label><Select id="condition" name="condition" defaultValue={v.condition ?? "New"}>{ASSET_CONDITIONS.map((c) => <option key={c}>{c}</option>)}</Select></div>
      <div><Label htmlFor="scope" required>Personal or team asset</Label><Select id="scope" name="scope" defaultValue={v.scope ?? "Personal"}>{ASSET_SCOPES.map((c) => <option key={c}>{c}</option>)}</Select></div>
      <div><Label htmlFor="location_id">On-site location</Label><Select id="location_id" name="location_id" defaultValue={v.location_id ?? ""}><option value="">Not fixed to a site</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></div>
      {v.status === "Assigned"
        ? <div><Label>Status</Label><p className="py-2 text-sm text-ink-2">Assigned. Mark it returned on the asset&apos;s page to change this.</p></div>
        : <div><Label htmlFor="status">Status</Label><Select id="status" name="status" defaultValue={v.status ?? "Available"}>{["Available", "In repair", "Retired"].map((c) => <option key={c}>{c}</option>)}</Select></div>}
      <div className="sm:col-span-2"><Label htmlFor="photo">Photo</Label><FileInput name="photo" id="photo" accept="image/jpeg,image/png,image/webp" capture /></div>
      <div className="sm:col-span-2"><Label htmlFor="notes">Notes</Label><Textarea id="notes" name="notes" rows={2} defaultValue={v.notes ?? ""} /></div>
      <div className="flex gap-2 sm:col-span-2"><Button variant="primary" type="submit">Save asset</Button><LinkButton href={cancel}>Cancel</LinkButton></div>
    </form>
  );
}
