import "server-only";

/**
 * US Harmonized Tariff Schedule (HTS) codes from the USITC's public search API (https://hts.usitc.gov/reststop/search).
 * No key is needed; only the search word or code is sent. Results are kept for a day (the schedule changes a few times a year).
 *
 * Medicines are classified in chapter 30: 3004 (medicaments in measured doses or for retail sale), 3002 (immunological
 * products such as monoclonal antibodies, vaccines, blood products) and 3003 (not in measured doses). Many active
 * substances have their own 10-digit statistical line ("Containing oseltamivir or its salts"), so the suggestion
 * matches the product's active substance against those lines first.
 */
export type HtsLine = { code: string; description: string; path: string; duty: string; units: string; statistical: boolean };
export type HtsSuggestion = HtsLine & { why: string; exact: boolean };
export type HtsVerify =
  | { status: "match" | "differs" | "exists"; line: HtsLine; suggested: HtsSuggestion[]; message: string }
  | { status: "notfound" | "invalid" | "error"; message: string; suggested?: HtsSuggestion[] };

const API = "https://hts.usitc.gov/reststop/search?keyword=";
const EXPORT = "https://hts.usitc.gov/reststop/exportList";
export const HTS_SITE = "https://hts.usitc.gov/";
type Raw = { htsno: string; indent: string; description: string; general: string | null; units: string[] | null };
const cache = new Map<string, { at: number; rows: Raw[] }>();

async function search(keyword: string): Promise<Raw[]> {
  const k = keyword.trim().toLowerCase();
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < 24 * 3600_000) return hit.rows;
  const r = await fetch(API + encodeURIComponent(k), { signal: AbortSignal.timeout(20_000), headers: { Accept: "application/json", "User-Agent": "CRM HTS lookup" }, cache: "no-store" });
  if (!r.ok) throw new Error(`USITC ${r.status}`);
  const rows = ((await r.json()) as Raw[]).filter((x) => x && x.htsno);
  if (cache.size > 500) cache.clear();
  cache.set(k, { at: Date.now(), rows });
  return rows;
}

/** The last two levels of a path: enough to say what the line is. */
const short = (path: string) => path.split(" › ").slice(-2).join(" › ");
const clean = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").replace(/:$/, "").trim();
const digits = (s: string) => s.replace(/\D/g, "");

/** "30049092" / "3004909204" / "3004.90.92.04" → "3004.90.92" / "3004.90.92.04" (null when it can't be an HTS code). */
export function formatHts(input: string): string | null {
  const d = digits(input);
  if (![4, 6, 8, 10].includes(d.length)) return null;
  return [d.slice(0, 4), d.slice(4, 6), d.slice(6, 8), d.slice(8, 10)].filter(Boolean).join(".");
}

/** A heading's lines (e.g. all of 3004) with each line's full description path ("Medicaments … › Other › Containing …"). */
const headingCache = new Map<string, { at: number; lines: HtsLine[] }>();
async function heading(h: string): Promise<HtsLine[]> {
  const hit = headingCache.get(h);
  if (hit && Date.now() - hit.at < 24 * 3600_000) return hit.lines;
  // The export list has the untitled group rows too ("Other: › Anti-infective medicaments: › Antivirals:"), which give the lines their meaning.
  const next = String(Number(h) + 1).padStart(4, "0");
  const r = await fetch(`${EXPORT}?from=${h}&to=${next}&format=JSON&styles=false`, { signal: AbortSignal.timeout(20_000), headers: { Accept: "application/json", "User-Agent": "CRM HTS lookup" }, cache: "no-store" });
  if (!r.ok) throw new Error(`USITC ${r.status}`);
  const rows = ((await r.json()) as Raw[]).filter((x) => x && !(x.htsno ?? "").startsWith(next));
  const stack: { indent: number; text: string }[] = [];
  let duty = "";
  const lines: HtsLine[] = [];
  for (const x of rows) {
    const indent = Number(x.indent) || 0;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const text = clean(x.description);
    stack.push({ indent, text });
    if (!x.htsno) continue;
    if (x.general) duty = x.general; // 10-digit lines inherit the 8-digit line's duty rate.
    const path = stack.map((s) => (s.text.length > 70 ? `${s.text.slice(0, 67)}…` : s.text)).join(" › ");
    lines.push({ code: x.htsno, description: text, path, duty: x.general || duty, units: (x.units ?? []).join(", "), statistical: digits(x.htsno).length === 10 });
  }
  headingCache.set(h, { at: Date.now(), lines });
  return lines;
}

/** One line by code, with its path, or null when the schedule has no such line. */
export async function htsLine(code: string): Promise<HtsLine | null> {
  const f = formatHts(code);
  if (!f) return null;
  const inHeading = (await heading(f.slice(0, 4))).find((l) => l.code === f);
  if (inHeading) return inHeading;
  const raw = (await search(f)).find((x) => x.htsno === f);
  return raw ? { code: raw.htsno, description: clean(raw.description), path: clean(raw.description), duty: raw.general ?? "", units: (raw.units ?? []).join(", "), statistical: digits(raw.htsno).length === 10 } : null;
}

/** Active substances from the product's name ("Ozempic (semaglutide)") and description ("Active ingredients: …"). */
export function substancesOf(name: string, description: string): string[] {
  const out: string[] = [];
  const inParens = name.match(/\(([^)]+)\)/);
  if (inParens) out.push(...inParens[1].split(/[;,/+]| and /i));
  const line = description.match(/Active (?:ingredients?|substances?):\s*(.+)/i);
  if (line) out.push(...line[1].split(/[;,/+]| and /i));
  const words = out
    .map((s) => s.toLowerCase().replace(/\d.*$/, "").replace(/\b(hydrochloride|hcl|sodium|potassium|calcium|acetate|sulfate|sulphate|maleate|tartrate|citrate|mesylate|besylate|succinate|fumarate|phosphate|bromide|chloride|monohydrate|dihydrate|anhydrous)\b/g, "").trim())
    .filter((s) => s.length >= 4 && s !== "—");
  // The brand name too: some lines name products ("Tolmetin").
  const brand = name.replace(/\(.*$/, "").trim().toLowerCase();
  if (!words.length && brand.length >= 4) words.push(brand.split(/\s+/)[0]);
  return [...new Set(words)];
}

/** Suggested HTS codes for a medicine, best first. Exact = the line names the product's active substance. */
export async function suggestHts(p: { name?: string; description?: string; dosage_form?: string }): Promise<HtsSuggestion[]> {
  const subs = substancesOf(p.name ?? "", p.description ?? "");
  const lines = [...(await heading("3004")), ...(await heading("3002"))];
  const out: HtsSuggestion[] = [];
  const add = (l: HtsLine | undefined, why: string, exact: boolean) => { if (l && !out.some((o) => o.code === l.code)) out.push({ ...l, why, exact }); };
  const human = (l: HtsLine) => !/veterinary/i.test(l.path);

  for (const s of subs) {
    const word = s.split(/\s+/)[0];
    const re = new RegExp(`\\b${word.replace(/[^a-z0-9-]/g, "")}`, "i");
    // Lines that name the substance, preferring the most detailed (10-digit) ones.
    for (const l of lines.filter((l) => human(l) && re.test(l.description)).sort((a, b) => Number(b.statistical) - Number(a.statistical)))
      add(l, `Names ${word}`, true);
    // Then the whole schedule, for substances classified outside 3002 / 3004.
    if (!out.length) {
      try {
        for (const r of (await search(word)).filter((r) => /^300[2-4]/.test(r.htsno))) add(await htsLine(r.htsno) ?? undefined, `Names ${word}`, true);
      } catch { /* the heading lines above are enough */ }
    }
    // Groups by substance type.
    if (/mab$/.test(word)) add(lines.find((l) => l.code === "3002.15.00.11"), "Monoclonal antibody (-mab), in measured doses", false);
    if (/insulin/.test(word)) add(lines.find((l) => l.code === "3004.31.00.90"), "Insulin", false);
  }
  const text = `${p.name ?? ""} ${p.description ?? ""}`.toLowerCase();
  if (/vaccin/.test(text)) add(lines.find((l) => l.code === "3002.41.00.00"), "Vaccine for human medicine", false);
  if (/antibod|monoclonal/.test(text)) add(lines.find((l) => l.code === "3002.15.00.11"), "Monoclonal antibody, in measured doses", false);
  return out.slice(0, 12);
}

/** Search the schedule by word or code, for the pop-up's own search box. Medicines (chapter 30) first. */
export async function searchHts(q: string): Promise<HtsLine[]> {
  const f = formatHts(q);
  const term = f ?? q.trim();
  if (term.length < 3) return [];
  const raw = await search(term);
  const out: HtsLine[] = [];
  for (const r of raw.sort((a, b) => Number(b.htsno.startsWith("30")) - Number(a.htsno.startsWith("30"))).slice(0, 25)) {
    const l = r.htsno.startsWith("30") ? await htsLine(r.htsno) : null;
    out.push(l ?? { code: r.htsno, description: clean(r.description), path: clean(r.description), duty: r.general ?? "", units: (r.units ?? []).join(", "), statistical: digits(r.htsno).length === 10 });
  }
  return out;
}

export type HtsProductCheck = {
  status: "match" | "exists" | "differs" | "notfound" | "invalid" | "missing" | "error";
  message: string;
  /** The code to use instead (or for a product with none), when one names the product's active substance. */
  fix: { code: string; description: string } | null;
};

/** One product's HTS code, for the "HTS code check" page: is it in the schedule, and does it fit the product? */
export async function checkProductHts(p: { name?: string; description?: string; hts_code?: string | null }): Promise<HtsProductCheck> {
  const best = (s: HtsSuggestion[] | undefined) => {
    const b = (s ?? []).find((x) => x.exact && x.statistical) ?? (s ?? []).find((x) => x.exact);
    return b ? { code: b.code, description: b.description } : null;
  };
  const code = (p.hts_code ?? "").trim();
  if (!code) {
    try {
      const fix = best(await suggestHts(p));
      return { status: "missing", fix, message: fix ? `No HTS code. Suggested: ${fix.code} (${fix.description}).` : "No HTS code, and no HTS line names this product's active substance. Use 🔎 Find on the product." };
    } catch { return { status: "error", fix: null, message: "The USITC HTS website couldn't be reached." }; }
  }
  const v = await verifyHts(code, p);
  const fix = v.status === "differs" || v.status === "notfound" || v.status === "invalid" ? best(v.suggested) : null;
  return { status: v.status, message: v.message, fix: fix && fix.code !== formatHts(code) ? fix : null };
}

/** Check a typed code against the schedule, and against what fits the product. */
export async function verifyHts(code: string, p: { name?: string; description?: string }): Promise<HtsVerify> {
  const f = formatHts(code);
  if (!f) return { status: "invalid", message: "An HTS code has 8 or 10 digits, e.g. 3004.90.92 or 3004.90.92.04." };
  let line: HtsLine | null, suggested: HtsSuggestion[] = [];
  try {
    line = await htsLine(f);
    suggested = (p.name || p.description) ? await suggestHts(p).catch(() => []) : [];
  } catch {
    return { status: "error", message: "The USITC HTS website couldn't be reached just now, so the code wasn't checked." };
  }
  if (!line) return { status: "notfound", message: `${f} is not in the US Harmonized Tariff Schedule. Check the digits.`, suggested };
  const exact = suggested.filter((s) => s.exact);
  if (!exact.length) return { status: "exists", line, suggested, message: `${f} is a valid HTS code: ${short(line.path)}.${digits(f).length === 8 ? " Customs usually needs the 10-digit code." : ""}` };
  if (exact.some((s) => s.code === f || s.code.startsWith(`${f}.`)))
    return { status: "match", line, suggested, message: `${f} is ${short(line.path)}, which names this product’s active substance.` };
  return { status: "differs", line, suggested, message: `${f} exists (${short(line.path)}), but it doesn't match this product's active substance. Suggested: ${exact.slice(0, 2).map((s) => `${s.code} (${s.description})`).join(" or ")}.` };
}
