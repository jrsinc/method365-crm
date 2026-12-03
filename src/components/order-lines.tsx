"use client";
import { useState, useTransition } from "react";
import { saveOrderLines } from "@/lib/actions/orders";
import type { OrderKind, OrderLine } from "@/lib/orders";
import { askPassword } from "./password-prompt";
import { Button, Input, Notice } from "./ui";
import { money2 } from "@/lib/format";
import { materialLabel } from "@/lib/goods";
import { ProductSearch, type SearchableProduct } from "./product-search";
import { ProductLookupDialog, createFromRegister } from "./product-lookup-dialog";
import { NewProductDialog } from "./new-product-dialog";

type Product = SearchableProduct & { unit_price: number; unit_cost: number | null; material_id_type: string | null; manufacturer: string | null; pack_size: string | null; uom: string | null };

/**
 * An order's lines: products with quantity and price (a sales order) or cost (a purchase order). Add products by
 * typing, or a custom line. Saved with "Save lines" and the user's password.
 */
export function OrderLines({ kind, orderId, initial, products, currency, editable, totals }: {
  kind: OrderKind; orderId: string; initial: OrderLine[]; products: Product[]; currency: string; editable: boolean;
  totals: { discountPct?: number; taxPct?: number; handling?: number; shipping?: number };
}) {
  const [lines, setLines] = useState<OrderLine[]>(initial);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [lookup, setLookup] = useState<string | null>(null);
  const [newProduct, setNewProduct] = useState<string | null>(null);
  const po = kind === "purchase-orders";
  const update = (i: number, patch: Partial<OrderLine>) => { setLines((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x))); setDirty(true); };
  const add = (l: OrderLine) => { setLines((xs) => [...xs, l]); setDirty(true); };
  const subtotal = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0), 0);
  const afterDiscount = subtotal * (1 - (totals.discountPct ?? 0) / 100);
  const total = po ? subtotal + (totals.shipping ?? 0) : afterDiscount * (1 + (totals.taxPct ?? 0) / 100) + (totals.handling ?? 0);
  const m = (n: number) => money2(n, currency);

  return (
    <div>
      <ProductLookupDialog
        open={lookup !== null} query={lookup ?? ""} onClose={() => setLookup(null)} pickLabel={po ? "Add to PO" : "Add to order"}
        onPick={async (c) => {
          setLookup(null);
          const r = await createFromRegister(c, po ? "a purchase order" : "a sales order");
          if (!r) return;
          if ("error" in r) { setMsg({ tone: "red", text: r.error }); return; }
          const p = r.product;
          add({
            product_id: p.id, description: p.name, material_id_type: p.material_id_type, material_id: p.material_id, manufacturer: p.manufacturer,
            pack_size: p.pack_size, uom: p.uom, lot_number: null, expiry: null, quantity: 1, unit_price: po ? Number(p.unit_cost) || 0 : Number(p.unit_price) || 0,
          });
          setMsg({ tone: "green", text: `${p.name} ${r.existing ? "is already in" : "added to"} the Product Master (${p.number ?? ""}). Enter the ${po ? "cost" : "price"}, then Save lines.` });
        }}
      />
      <NewProductDialog
        name={newProduct} onClose={() => setNewProduct(null)}
        onSaved={(p) => {
          add({
            product_id: p.id, description: p.name, material_id_type: p.material_id_type, material_id: p.material_id, manufacturer: p.manufacturer,
            pack_size: p.pack_size, uom: p.uom, lot_number: null, expiry: null, quantity: 1, unit_price: po ? Number(p.unit_cost) || 0 : Number(p.unit_price) || 0,
          });
          setMsg({ tone: "green", text: `${p.name} added to the Product Master (${p.number ?? ""}${p.status !== "Active" ? ", pending approval" : ""}) and to the order. Check the ${po ? "cost" : "price"}, then Save lines.` });
        }}
      />
      {msg && <div className="px-4 pt-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-ink-2">
              <th className="w-10 px-3 py-2 text-right font-medium">#</th>
              <th className="px-3 py-2 font-medium">Product</th>
              <th className="w-24 px-3 py-2 text-right font-medium">Qty (packs)</th>
              <th className="w-32 px-3 py-2 text-right font-medium">{po ? "Unit cost" : "Unit price"}</th>
              <th className="w-28 px-3 py-2 font-medium">Lot</th>
              <th className="w-28 px-3 py-2 font-medium">Expiry</th>
              <th className="w-32 px-3 py-2 text-right font-medium">Amount</th>
              {editable && <th className="w-10" data-nocopy />}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i} className="border-b border-line align-top">
                <td className="px-3 py-2 pt-3 text-right tabular-nums text-ink-3">{i + 1}</td>
                <td className="px-3 py-2">
                  {l.product_id || !editable
                    ? <p className="font-medium">{l.description}</p>
                    : <Input aria-label="Product title" value={l.description} onChange={(e) => update(i, { description: e.target.value })} placeholder="Product title" />}
                  <p className="text-xs text-ink-2">{[materialLabel(l), l.pack_size && `Pack: ${l.pack_size}`, l.manufacturer && `MFG: ${l.manufacturer}`].filter(Boolean).join(" · ")}</p>
                </td>
                <td className="px-3 py-2 text-right">
                  {editable ? <Input aria-label="Quantity" type="number" min={0} step="any" className="text-right" value={l.quantity} onChange={(e) => update(i, { quantity: Number(e.target.value) })} /> : l.quantity}
                </td>
                <td className="px-3 py-2 text-right">
                  {editable ? <Input aria-label={po ? "Unit cost" : "Unit price"} type="number" min={0} step="0.01" className="text-right" value={l.unit_price} onChange={(e) => update(i, { unit_price: Number(e.target.value) })} />
                    : (l.unit_price ? m(l.unit_price) : "—")}
                </td>
                <td className="px-3 py-2">{editable ? <Input aria-label="Lot" value={l.lot_number ?? ""} placeholder="TBD" onChange={(e) => update(i, { lot_number: e.target.value })} /> : (l.lot_number || "TBD")}</td>
                <td className="px-3 py-2">{editable ? <Input aria-label="Expiry" value={l.expiry ?? ""} placeholder="TBD" onChange={(e) => update(i, { expiry: e.target.value })} /> : (l.expiry || "TBD")}</td>
                <td className={`px-3 py-2 pt-3 text-right tabular-nums ${!l.unit_price ? "text-danger" : ""}`}>{l.unit_price ? m((Number(l.quantity) || 0) * (Number(l.unit_price) || 0)) : "No price"}</td>
                {editable && <td className="px-1 py-2 pt-2" data-nocopy><Button type="button" variant="ghost" size="sm" aria-label="Remove line" onClick={() => { setLines((xs) => xs.filter((_, j) => j !== i)); setDirty(true); }}>✕</Button></td>}
              </tr>
            ))}
            {lines.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-ink-2">No lines yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-4 p-4">
        {editable ? (
          <div className="flex flex-wrap items-start gap-2">
            <div className="w-full sm:w-96">
              <ProductSearch
                products={products}
                placeholder="Add a product: type its name, NDC or Material ID…"
                isPickable={(p) => p.active !== 0}
                onPick={(p) => add({
                  product_id: p.id, description: p.name, material_id_type: p.material_id_type, material_id: p.material_id ?? null,
                  manufacturer: p.manufacturer, pack_size: p.pack_size, uom: p.uom, lot_number: null, expiry: null, quantity: 1,
                  unit_price: po ? Number(p.unit_cost) || 0 : Number(p.unit_price) || 0,
                })}
                onCreate={(t) => setNewProduct(t)}
                onLookup={(t) => setLookup(t)}
              />
            </div>
            <Button type="button" variant="primary" disabled={!dirty || pending} onClick={async () => {
              const pw = await askPassword(`Enter your password to save the ${po ? "purchase" : "sales"} order lines.`);
              if (!pw) return;
              start(async () => {
                const r = await saveOrderLines(kind, orderId, lines, pw);
                setMsg(r.ok ? { tone: "green", text: "Lines saved." } : { tone: "red", text: r.error ?? "Could not save." });
                if (r.ok) setDirty(false);
              });
            }}>{pending ? "Saving…" : "Save lines"}</Button>
          </div>
        ) : <span />}
        <dl className="min-w-56 space-y-1 text-sm tabular-nums">
          <div className="flex justify-between gap-6"><dt className="text-ink-2">Subtotal</dt><dd>{m(subtotal)}</dd></div>
          {!po && (totals.discountPct ?? 0) > 0 && <div className="flex justify-between gap-6"><dt className="text-ink-2">Discount ({totals.discountPct}%)</dt><dd>−{m(subtotal - afterDiscount)}</dd></div>}
          {!po && (totals.taxPct ?? 0) > 0 && <div className="flex justify-between gap-6"><dt className="text-ink-2">Tax ({totals.taxPct}%)</dt><dd>{m(afterDiscount * (totals.taxPct ?? 0) / 100)}</dd></div>}
          {!po && (totals.handling ?? 0) > 0 && <div className="flex justify-between gap-6"><dt className="text-ink-2">Handling</dt><dd>{m(totals.handling ?? 0)}</dd></div>}
          {po && (totals.shipping ?? 0) > 0 && <div className="flex justify-between gap-6"><dt className="text-ink-2">Shipping</dt><dd>{m(totals.shipping ?? 0)}</dd></div>}
          <div className="flex justify-between gap-6 border-t border-line pt-1 font-semibold"><dt>Total</dt><dd>{m(total)}</dd></div>
          {dirty && <p className="text-xs font-normal text-ink-3">Not saved yet.</p>}
        </dl>
      </div>
    </div>
  );
}
