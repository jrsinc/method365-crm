"use server";

import { revalidatePath } from "next/cache";
import { requireUser, can } from "../auth/dal";
import { RESOURCES } from "../resources";
import { canCreate } from "../records";
import { moduleLevel } from "../roles";
import { confirmEdit } from "../auth/reauth";
import { audit } from "../audit";
import { lookupDin, lookupEu, lookupNdc, type LookupFields, type LookupResult } from "../product-lookup";
import { createProduct, type ProductSummary } from "../product-create";
import { fits, suggestHts } from "../hts";

/** Look a product up in the FDA (NDC or name), Health Canada (DIN or name) or EMA (EU, by name). */
export async function lookupProduct(market: string, query: string): Promise<LookupResult> {
  const user = await requireUser();
  // Anyone who can add products somewhere (Product Master, or as Pending Approval from a deal or quote) may look one up.
  if (moduleLevel(user.role, "catalogue") === "none" && !can(user, "records.write")) return { ok: false, error: "Your role can't add products." };
  const q = String(query ?? "").trim().slice(0, 120);
  if (!q) return { ok: false, error: "Type the number or the product name to look up." };
  if (market === "DIN") return lookupDin(q);
  if (market === "EU MA") return lookupEu(q);
  return lookupNdc(q);
}

/**
 * Create a product from a lookup result (the pop-up in quotes, orders and product drop-downs). Asks for the password.
 * Product managers create it Active; others Pending Approval. An existing product with the same NDC / DIN is used instead.
 */
export async function createProductFromLookup(fields: LookupFields, password: string, origin: string):
  Promise<{ ok: true; product: ProductSummary; existing: boolean } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!can(user, "records.write") && !canCreate(RESOURCES.catalogue, user)) return { ok: false, error: "Your role can't add products." };
  if (!(await confirmEdit(user, password, "catalogue", null))) return { ok: false, error: "That password isn't right. Nothing was created." };
  if (!fields?.name?.trim()) return { ok: false, error: "The product needs a name." };
  // HTS code from hts.usitc.gov when a 10-digit line names the active substance (it can be changed on the product page).
  const hts = (await suggestHts({ name: fields.name, description: fields.description }).catch(() => [])).find((s) => fits(s) && s.statistical);
  const r = createProduct(user, { ...fields, name: fields.name.trim(), hts_code: hts?.code }, `Added from ${String(origin ?? "the CRM").slice(0, 120)} (register lookup).`);
  if (!r.existing) {
    await audit(user, "create", "catalogue", r.product.id, { from: origin, via: "register lookup", status: r.product.status });
    revalidatePath("/catalogue");
  }
  return { ok: true, ...r };
}
