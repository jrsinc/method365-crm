"use client";
import Link from "@/components/link";
import { useActionState, useRef, useState } from "react";
import { ProductSearch } from "./product-search";
import { ProductLookupDialog } from "./product-lookup-dialog";
import { NewProductDialog } from "./new-product-dialog";
import type { LookupFields } from "@/lib/product-lookup";
import type { LineState } from "@/lib/actions/deal-lines";
import { Badge, Input, Label, Notice, Select, Button } from "./ui";
import { Submit } from "./submit";
import { GoodsDescription } from "./goods-table";
import { unitOf, type GoodsInfo } from "@/lib/goods";

type Line = {
  id: string; product_id: string | null; description: string; quantity: number; target_price: number | null; status: string | null; sku: string | null;
  dosage_form?: string | null; pack_size?: string | null; sourcing_href: string;
  weight_kg?: number | null; length_cm?: number | null; width_cm?: number | null; height_cm?: number | null;
} & GoodsInfo;
type Product = { id: string; name: string; sku: string | null; status: string; unit_price: number; lot_number: string | null; expiry: string | null; material_id: string | null; number?: string | null };

const kg = (n: number) => `${Number(n.toFixed(3)).toLocaleString("en-US")} kg`;
/** "0.12 kg · 10 × 5 × 3 cm" for a line's product (each pack). */
function sizeText(l: { weight_kg?: number | null; length_cm?: number | null; width_cm?: number | null; height_cm?: number | null }) {
  const dims = [l.length_cm, l.width_cm, l.height_cm];
  return [
    l.weight_kg != null ? `${kg(Number(l.weight_kg))} per pack` : "",
    dims.some((d) => d != null) ? `${dims.map((d) => (d == null ? "?" : Number(d))).join(" × ")} cm` : "",
  ].filter(Boolean).join(" · ");
}

export function DealLines({
  lines, products, editable, productTypes, dosageForms, canManageProducts, addAction, addNewAction, removeAction, currency,
}: {
  dosageForms: string[];
  lines: Line[];
  products: Product[];
  editable: boolean;
  productTypes: string[];
  canManageProducts: boolean;
  addAction: (prev: LineState, fd: FormData) => Promise<LineState>;
  addNewAction: (prev: LineState, fd: FormData) => Promise<LineState>;
  removeAction: (lineId: string) => Promise<void>;
  currency: string;
}) {
  const [addState, add] = useActionState(addAction, {});
  const [newState, addNew] = useActionState(addNewAction, {});
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"pick" | "new">("pick");
  // The register pop-up fills the New product form; the form is re-drawn (key) with the found details.
  const [lookup, setLookup] = useState<string | null>(null);
  const [found, setFound] = useState<{ key: number; f: LookupFields; source: string } | null>(null);
  const [newProduct, setNewProduct] = useState<string | null>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  const pickForm = useRef<HTMLFormElement>(null);
  const pickedId = useRef<HTMLInputElement>(null);
  const fmt = (n: number | null) => (n == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(n));
  const total = lines.reduce((s, l) => s + (l.target_price ?? 0) * l.quantity, 0);
  const totalKg = lines.reduce((s, l) => s + (Number(l.weight_kg) || 0) * l.quantity, 0);

  return (
    <div>
      <ProductLookupDialog
        open={lookup !== null} query={lookup ?? ""} onClose={() => setLookup(null)} pickLabel="Use this"
        onPick={(c, source) => { setLookup(null); setFound({ key: Date.now(), f: c.fields, source }); setMode("new"); }}
      />
      <NewProductDialog
        name={newProduct} onClose={() => setNewProduct(null)}
        onSaved={(p) => { setMode("pick"); setTimeout(() => { if (pickedId.current) pickedId.current.value = p.id; pickForm.current?.requestSubmit(); }, 50); }}
      />
      {lines.length === 0 ? (
        <p className="px-4 py-4 text-ink-3">No products yet. Add what the customer asked for so quotes and supplier requests can be raised against it.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-2">
                <th className="w-12 px-4 py-2 text-right font-medium">Sl No.</th>
                <th className="px-3 py-2 font-medium">Description of Goods</th><th className="px-3 py-2 text-right font-medium">Quantity</th>
                <th className="px-3 py-2 text-right font-medium">Unit price</th><th className="px-3 py-2 font-medium">per</th><th className="px-3 py-2 text-right font-medium">Amount</th><th className="px-3 py-2" data-nocopy />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, n) => (
                <tr key={l.id} className="border-b border-line align-top">
                  <td className="px-4 py-2 text-right tabular-nums text-ink-3">{n + 1}</td>
                  <td className="px-3 py-2">
                    {l.product_id ? <Link href={`/catalogue/${l.product_id}`} className="font-medium hover:underline">{l.description}</Link> : <span className="font-medium">{l.description}</span>}
                    {l.status && l.status !== "Active" && <span className="ml-2"><Badge>{l.status}</Badge></span>}
                    {(l.dosage_form || l.pack_size) && <p className="text-xs text-ink-2">{[l.dosage_form, l.pack_size].filter(Boolean).join(" · ")}</p>}
                    {sizeText(l) && <p className="text-xs text-ink-2">{sizeText(l)}</p>}
                    {l.product_id && <GoodsDescription title="" goods={l} className="text-ink-2" />}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.quantity}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmt(l.target_price)}</td>
                  <td className="px-3 py-2">{unitOf(l.product_id ? l : null)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmt(l.target_price == null ? null : l.target_price * l.quantity)}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap" data-nocopy>
                    <Link href={l.sourcing_href} className="text-xs text-accent hover:underline">Ask suppliers</Link>
                    {editable && (
                      <form action={removeAction.bind(null, l.id)} className="ml-3 inline" data-confirm-password="Enter your password to remove this product line.">
                        <button className="text-xs text-danger hover:underline">Remove</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={5} className="px-3 py-2 text-right text-xs text-ink-2">Total{totalKg ? ` · ${kg(totalKg)} total weight` : ""}</td><td className="px-3 py-2 text-right font-semibold tabular-nums">{fmt(total)}</td><td data-nocopy /></tr></tfoot>
          </table>
        </div>
      )}

      {editable && (
        <div className="border-t border-line p-4">
          <div className="mb-3 flex gap-1 rounded-md border border-line p-0.5 text-xs font-medium w-fit" role="tablist">
            <button type="button" role="tab" aria-selected={mode === "pick"} onClick={() => setMode("pick")} className={`rounded px-2.5 py-1 ${mode === "pick" ? "bg-accent text-accent-ink" : "text-ink-2"}`}>Add from Product Master</button>
            <button type="button" role="tab" aria-selected={mode === "new"} onClick={() => setMode("new")} className={`rounded px-2.5 py-1 ${mode === "new" ? "bg-accent text-accent-ink" : "text-ink-2"}`}>New product</button>
          </div>

          {mode === "pick" ? (
            <form ref={pickForm} action={add} data-confirm-password="Enter your password to add this product line." className="grid gap-3 sm:grid-cols-4 lg:grid-cols-[1fr_90px_120px_110px_110px] sm:items-end">
              {addState.error && <div className="sm:col-span-4 lg:col-span-5"><Notice tone="red">{addState.error}</Notice></div>}
              {addState.ok && <div className="sm:col-span-4 lg:col-span-5"><Notice tone="green">{addState.ok}</Notice></div>}
              <input ref={pickedId} type="hidden" name="product_id" />
              <div className="sm:col-span-4 lg:col-span-1">
                <Label htmlFor="dl_search">Product</Label>
                <ProductSearch
                  id="dl_search"
                  products={products}
                  onPick={(p) => { if (pickedId.current) pickedId.current.value = p.id; pickForm.current?.requestSubmit(); }}
                  onCreate={(q) => { setQuery(q); setNewProduct(q); }}
                  onLookup={(q) => setLookup(q)}
                />
              </div>
              <div><Label htmlFor="dl_qty">Quantity</Label><Input id="dl_qty" name="quantity" type="number" min={0} step="any" defaultValue={1} /></div>
              <div><Label htmlFor="dl_price">Unit price</Label><Input id="dl_price" name="target_price" type="number" min={0} step="0.01" placeholder="Sales price" /></div>
              <div><Label htmlFor="dl_lot">LOT</Label><Input id="dl_lot" name="lot_number" placeholder="Product's" /></div>
              <div><Label htmlFor="dl_exp">EXP</Label><Input id="dl_exp" name="expiry" placeholder="Product's" /></div>
              <p className="text-xs text-ink-3 sm:col-span-4 lg:col-span-5">Type the product&apos;s name, NDC or Material ID and pick it: it&apos;s added straight away (set the quantity and price first if they differ). It also goes onto this opportunity&apos;s Draft quotes.</p>
            </form>
          ) : (
            <form key={found?.key ?? 0} action={addNew} data-confirm-password="Enter your password to add this product." className="grid gap-3 sm:grid-cols-3">
              <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
                <Button type="button" onClick={() => setLookup(nameBox.current?.value.trim() || query.trim())}>🔎 Look up in FDA / Health Canada / EMA</Button>
                <span className="text-xs text-ink-3">{found ? `Filled in from ${found.source}. Check it, add price and quantity, then create.` : "Fills in the name, NDC / DIN, manufacturer, dosage form and pack size."}</span>
              </div>
              <input type="hidden" name="material_id_type" value={found?.f.material_id_type ?? ""} />
              <input type="hidden" name="material_id" value={found?.f.material_id ?? ""} />
              <input type="hidden" name="description" value={found?.f.description ?? ""} />
              {found?.f.material_id && <p className="text-sm sm:col-span-3">{found.f.material_id_type ?? "NDC"}: <strong>{found.f.material_id}</strong></p>}
              {newState.error && <div className="sm:col-span-3"><Notice tone="red">{newState.error}</Notice></div>}
              {newState.ok && <div className="sm:col-span-3"><Notice tone="green">{newState.ok}</Notice></div>}
              <div className="sm:col-span-2"><Label htmlFor="np_name" required>Product name</Label><Input ref={nameBox} id="np_name" name="name" defaultValue={found?.f.name ?? query.trim()} required /></div>
              <div>
                <Label htmlFor="np_type">Type</Label>
                <Select id="np_type" name="type" defaultValue="Product">{productTypes.map((t) => <option key={t}>{t}</option>)}</Select>
              </div>
              <div><Label htmlFor="np_mfr">Manufacturer</Label><Input id="np_mfr" name="manufacturer" defaultValue={found?.f.manufacturer ?? ""} /></div>
              <div>
                <Label htmlFor="np_dosage">Dosage form</Label>
                <Input id="np_dosage" name="dosage_form" list="np_dosage_list" placeholder="e.g. Tablet" defaultValue={found?.f.dosage_form ?? ""} />
                <datalist id="np_dosage_list">{dosageForms.map((d) => <option key={d} value={d} />)}</datalist>
              </div>
              <div><Label htmlFor="np_pack">Pack size</Label><Input id="np_pack" name="pack_size" placeholder="e.g. 30 tablets" defaultValue={found?.f.pack_size ?? ""} /></div>
              <div><Label htmlFor="np_uom">Unit (per)</Label><Input id="np_uom" name="uom" placeholder="EACH" /></div>
              <div><Label htmlFor="np_lot">LOT</Label><Input id="np_lot" name="lot_number" placeholder="TBD" /></div>
              <div><Label htmlFor="np_exp">EXP</Label><Input id="np_exp" name="expiry" placeholder="TBD" /></div>
              <div><Label htmlFor="np_price">Unit price</Label><Input id="np_price" name="unit_price" type="number" min={0} step="0.01" /></div>
              <div><Label htmlFor="np_qty">Quantity</Label><Input id="np_qty" name="quantity" type="number" min={0} step="any" defaultValue={1} /></div>
              <div className="flex items-end gap-2 sm:col-span-2">
                <Submit>Create product and add line</Submit>
                <Button type="button" variant="ghost" onClick={() => setMode("pick")}>Back to list</Button>
              </div>
              <p className="text-xs text-ink-3 sm:col-span-3">
                {canManageProducts ? "The product is added to the Product Master as Active." : "The product is added to the Product Master as Pending Approval, and product managers are notified."}
              </p>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
