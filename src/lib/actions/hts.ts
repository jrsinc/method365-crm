"use server";

import { requireUser } from "../auth/dal";
import { searchHts, suggestHts, verifyHts, type HtsLine, type HtsSuggestion, type HtsVerify } from "../hts";

type Product = { name?: string; description?: string; dosage_form?: string };
const clip = (p: Product): Product => ({
  name: String(p?.name ?? "").slice(0, 200), description: String(p?.description ?? "").slice(0, 4000), dosage_form: String(p?.dosage_form ?? "").slice(0, 80),
});

/** HTS codes that fit the product (from its name and active substance), from the USITC schedule. */
export async function htsSuggestions(p: Product): Promise<{ ok: true; lines: HtsSuggestion[] } | { ok: false; error: string }> {
  await requireUser();
  try { return { ok: true, lines: await suggestHts(clip(p)) }; }
  catch { return { ok: false, error: "The USITC HTS website couldn't be reached just now. Try again in a minute." }; }
}

/** Search the HTS schedule by word or code (the pop-up's search box). */
export async function htsSearch(q: string): Promise<{ ok: true; lines: HtsLine[] } | { ok: false; error: string }> {
  await requireUser();
  try { return { ok: true, lines: await searchHts(String(q ?? "").slice(0, 80)) }; }
  catch { return { ok: false, error: "The USITC HTS website couldn't be reached just now. Try again in a minute." }; }
}

/** Is the typed code in the schedule, and does it fit the product? */
export async function htsVerify(code: string, p: Product): Promise<HtsVerify> {
  await requireUser();
  return verifyHts(String(code ?? "").slice(0, 30), clip(p));
}
