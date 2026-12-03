"use server";

import { revalidatePath } from "next/cache";
import { requireUser, can } from "../auth/dal";
import { moduleLevel } from "../roles";
import { RESOURCES } from "../resources";
import { getRecord, updateRecord } from "../records";
import { confirmEdit } from "../auth/reauth";
import { logChange } from "../reviews";
import { audit } from "../audit";
import { checkProductHts, formatHts, type HtsProductCheck } from "../hts";

/** Check a batch of products' HTS codes against hts.usitc.gov (the page sends 10 at a time). */
export async function htsCheckProducts(ids: string[]): Promise<Record<string, HtsProductCheck>> {
  const user = await requireUser();
  if (moduleLevel(user.role, "catalogue") === "none") return {};
  const out: Record<string, HtsProductCheck> = {};
  for (const id of (Array.isArray(ids) ? ids : []).slice(0, 25)) {
    const p = getRecord(RESOURCES.catalogue, user, String(id));
    if (!p) continue;
    out[String(id)] = await checkProductHts({ name: String(p.name ?? ""), description: String(p.description ?? ""), hts_code: p.hts_code == null ? "" : String(p.hts_code) })
      .catch(() => ({ status: "error" as const, message: "The USITC HTS website couldn't be reached.", fix: null }));
  }
  return out;
}

/** Save HTS codes picked on the check page. One password; each product is logged like a normal edit. */
export async function setHtsCodes(changes: { id: string; code: string }[], password: string): Promise<{ ok: boolean; saved: string[]; error?: string }> {
  const user = await requireUser();
  if (!can(user, "products.manage")) return { ok: false, saved: [], error: "Only people who manage products can change HTS codes." };
  if (!(await confirmEdit(user, password, "catalogue", null))) return { ok: false, saved: [], error: "That password isn't right. Nothing was changed." };
  const saved: string[] = [];
  for (const c of (Array.isArray(changes) ? changes : []).slice(0, 1000)) {
    const code = formatHts(String(c?.code ?? ""));
    const before = code ? getRecord(RESOURCES.catalogue, user, String(c.id)) : null;
    if (!code || !before || before.hts_code === code) continue;
    const r = updateRecord(RESOURCES.catalogue, user, before, { hts_code: code });
    if (!r.ok) continue;
    await logChange(user, RESOURCES.catalogue, before, getRecord(RESOURCES.catalogue, user, String(c.id)), "HTS code check");
    saved.push(String(c.id));
  }
  await audit(user, "products.hts", "catalogue", null, { changed: saved.length });
  revalidatePath("/catalogue", "layout");
  return { ok: true, saved };
}
