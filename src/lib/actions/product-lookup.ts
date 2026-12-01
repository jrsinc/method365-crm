"use server";

import { requireUser } from "../auth/dal";
import { RESOURCES } from "../resources";
import { canCreate } from "../records";
import { lookupDin, lookupEu, lookupNdc, type LookupResult } from "../product-lookup";

/** Product form "Look up": details from the FDA (NDC), Health Canada (DIN) or EMA (EU, by name). */
export async function lookupProduct(market: string, query: string): Promise<LookupResult> {
  const user = await requireUser();
  if (!canCreate(RESOURCES.catalogue, user)) return { ok: false, error: "Your role can't add or change products." };
  const q = String(query ?? "").trim().slice(0, 120);
  if (!q) return { ok: false, error: "Type the number (or, for the EU, the medicine name) to look up." };
  if (market === "DIN") return lookupDin(q);
  if (market === "EU MA") return lookupEu(q);
  return lookupNdc(q);
}
