import "server-only";
import { all, get, newId, run, tx } from "./db";

/**
 * Sales orders (to customers, from a Won quote) and vendor purchase orders (to suppliers, usually from a sales order).
 * Both keep their own copy of the lines, so later changes to the quote or the Product Master don't change an order.
 */
export type OrderKind = "sales-orders" | "purchase-orders";
export const ORDER = {
  "sales-orders": { table: "sales_orders", items: "sales_order_items", fk: "sales_order_id", singular: "Sales order", short: "SO" },
  "purchase-orders": { table: "purchase_orders", items: "purchase_order_items", fk: "purchase_order_id", singular: "Purchase order", short: "PO" },
} as const;

export type OrderLine = {
  id?: string; product_id: string | null; description: string; material_id_type: string | null; material_id: string | null;
  manufacturer: string | null; pack_size: string | null; uom: string | null; lot_number: string | null; expiry: string | null;
  quantity: number; unit_price: number;
};

export function orderLines(kind: OrderKind, orderId: string): (OrderLine & { id: string; amount: number })[] {
  const o = ORDER[kind];
  return all<OrderLine & { id: string }>(
    `SELECT id, product_id, description, material_id_type, material_id, manufacturer, pack_size, uom, lot_number, expiry, quantity, unit_price
       FROM ${o.items} WHERE ${o.fk} = ? ORDER BY position, rowid`, orderId,
  ).map((l) => ({ ...l, quantity: Number(l.quantity) || 0, unit_price: Number(l.unit_price) || 0, amount: (Number(l.quantity) || 0) * (Number(l.unit_price) || 0) }));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Recalculate an order's subtotal and total from its lines (sales order: discount, tax, handling; PO: shipping). */
export function recalcOrder(kind: OrderKind, orderId: string) {
  const o = ORDER[kind];
  const { s } = get<{ s: number }>(`SELECT COALESCE(SUM(quantity * unit_price), 0) s FROM ${o.items} WHERE ${o.fk} = ?`, orderId)!;
  if (kind === "sales-orders") {
    const h = get<{ discount_pct: number | null; tax_pct: number | null; handling_charge: number | null }>(
      "SELECT discount_pct, tax_pct, handling_charge FROM sales_orders WHERE id = ?", orderId);
    const after = s * (1 - (Number(h?.discount_pct) || 0) / 100);
    const total = after * (1 + (Number(h?.tax_pct) || 0) / 100) + (Number(h?.handling_charge) || 0);
    run("UPDATE sales_orders SET subtotal = ?, total = ?, updated_at = datetime('now') WHERE id = ?", round2(s), round2(total), orderId);
  } else {
    const h = get<{ shipping_cost: number | null }>("SELECT shipping_cost FROM purchase_orders WHERE id = ?", orderId);
    run("UPDATE purchase_orders SET subtotal = ?, total = ?, updated_at = datetime('now') WHERE id = ?", round2(s), round2(s + (Number(h?.shipping_cost) || 0)), orderId);
  }
}

/** Replace an order's lines (callers check permission) and recalculate. Title and NDC come from the product when linked. */
export function writeOrderLines(kind: OrderKind, orderId: string, items: Partial<OrderLine>[]) {
  const o = ORDER[kind];
  const txt = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max) || null;
  const clean = items.slice(0, 300).map((i) => {
    const p = i.product_id ? get<{ id: string; name: string; material_id_type: string | null; material_id: string | null; manufacturer: string | null; pack_size: string | null; uom: string | null }>(
      "SELECT id, name, material_id_type, material_id, manufacturer, pack_size, uom FROM products WHERE id = ?", i.product_id) : undefined;
    return {
      product_id: p?.id ?? null,
      description: p ? p.name : (txt(i.description, 500) ?? ""),
      material_id_type: p?.material_id_type ?? txt(i.material_id_type, 20), material_id: p?.material_id ?? txt(i.material_id, 60),
      manufacturer: txt(i.manufacturer) ?? p?.manufacturer ?? null, pack_size: txt(i.pack_size, 100) ?? p?.pack_size ?? null,
      uom: txt(i.uom, 20) ?? p?.uom ?? null, lot_number: txt(i.lot_number, 100), expiry: txt(i.expiry, 50),
      quantity: Math.max(0, Number(i.quantity) || 0), unit_price: Math.max(0, Number(i.unit_price) || 0),
    };
  }).filter((i) => i.description);
  tx(() => {
    run(`DELETE FROM ${o.items} WHERE ${o.fk} = ?`, orderId);
    clean.forEach((i, pos) => run(
      `INSERT INTO ${o.items} (id, ${o.fk}, product_id, description, material_id_type, material_id, manufacturer, pack_size, uom, lot_number, expiry, quantity, unit_price, position)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      newId(), orderId, i.product_id, i.description, i.material_id_type, i.material_id, i.manufacturer, i.pack_size, i.uom, i.lot_number, i.expiry,
      i.quantity, i.unit_price, pos));
    recalcOrder(kind, orderId);
  });
  return clean.length;
}

/** What this supplier charges for a product: their lowest current price, else the Product Master supplier price. */
export function supplierCost(supplierId: string, productId: string | null): { price: number; currency: string | null } | null {
  if (!productId) return null;
  const sp = get<{ price: number; currency: string | null }>(
    `SELECT price, currency FROM supplier_prices WHERE supplier_id = ? AND product_id = ?
       AND (valid_to IS NULL OR valid_to = '' OR valid_to >= date('now')) ORDER BY price LIMIT 1`, supplierId, productId);
  if (sp) return sp;
  const p = get<{ unit_cost: number | null; currency: string | null }>("SELECT unit_cost, currency FROM products WHERE id = ?", productId);
  return p?.unit_cost != null ? { price: p.unit_cost, currency: p.currency } : null;
}
