import "server-only";
import { all, get, newId, run, tx } from "./db";
import { can } from "./auth/dal";
import { nextNumber } from "./settings";
import { notify } from "./notify";
import type { SessionUser } from "./auth/session";

export type NewProductFields = {
  name: string; material_id_type?: string | null; material_id?: string | null; manufacturer?: string | null;
  dosage_form?: string | null; pack_size?: string | null; uom?: string | null; description?: string | null;
  lot_number?: string | null; expiry?: string | null; unit_price?: number | null; type?: string | null; hts_code?: string | null;
};
export type ProductSummary = {
  id: string; name: string; number: string | null; status: string; active: number; unit_price: number; unit_cost: number | null;
  material_id_type: string | null; material_id: string | null; manufacturer: string | null; pack_size: string | null; uom: string | null;
  lot_number: string | null; expiry: string | null; hts_code: string | null; remark: string | null;
};

const SUMMARY = "id, name, number, status, active, unit_price, unit_cost, material_id_type, material_id, manufacturer, pack_size, uom, lot_number, expiry, hts_code, remark";
const bare = (s: string) => s.toLowerCase().replace(/[\s\-./]/g, "");

/** The product that already has this NDC / DIN (ignoring dashes, spaces, dots and slashes), if any. */
export function productWithMaterialId(materialId: string | null | undefined): ProductSummary | null {
  const b = bare(String(materialId ?? ""));
  if (!b) return null;
  return get<ProductSummary>(
    `SELECT ${SUMMARY} FROM products
      WHERE lower(replace(replace(replace(replace(replace(material_id, '-', ''), ' ', ''), '.', ''), '/', ''), char(9), '')) = ? LIMIT 1`, b) ?? null;
}

/**
 * A new product from any flow (opportunity, quote, order, a product drop-down), usually filled from the FDA /
 * Health Canada / EMA lookup. People who manage products create it Active; everyone else Pending Approval, and the
 * product managers are asked to check it. An existing product with the same NDC / DIN is returned instead.
 */
export function createProduct(user: SessionUser, f: NewProductFields, origin: string): { product: ProductSummary; existing: boolean } {
  const same = productWithMaterialId(f.material_id);
  if (same) return { product: same, existing: true };
  const manager = can(user, "products.manage");
  const status = manager ? "Active" : "Pending Approval";
  const t = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max) || null;
  const id = newId();
  const name = t(f.name, 200) ?? "New product";
  tx(() => {
    run(
      `INSERT INTO products (id, number, name, type, manufacturer, status, unit_price, currency, active, description,
         material_id_type, material_id, dosage_form, pack_size, uom, lot_number, expiry, hts_code, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'), datetime('now'))`,
      id, nextNumber("products"), name, t(f.type, 40) ?? "Product", t(f.manufacturer, 120), status, Number(f.unit_price) || 0, "USD", manager ? 1 : 0,
      [t(f.description, 4000), origin].filter(Boolean).join("\n"),
      t(f.material_id_type, 20) ?? "NDC", t(f.material_id, 60), t(f.dosage_form, 80), t(f.pack_size, 100), t(f.uom, 30), t(f.lot_number, 100), t(f.expiry, 50), t(f.hts_code, 50),
    );
    if (!manager) {
      for (const u of all<{ id: string }>("SELECT id FROM users WHERE role IN ('SALES_MANAGER','SUPER_ADMIN') AND active = 1"))
        notify(u.id, `New product awaiting approval: ${name}`, `/catalogue/${id}`, { heading: "A new product needs approval" });
    }
  });
  return { product: get<ProductSummary>(`SELECT ${SUMMARY} FROM products WHERE id = ?`, id)!, existing: false };
}
