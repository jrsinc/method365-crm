import "server-only";

/**
 * Product details from official public registers, to fill the Product Master:
 *  - USA:    openFDA NDC Directory (https://open.fda.gov/apis/drug/ndc/), by NDC. Optional OPENFDA_API_KEY raises the daily limit.
 *  - Canada: Health Canada Drug Product Database API (https://health-products.canada.ca/api/drug/), by DIN.
 *  - EU:     the European Commission's Union Register of medicinal products (every centrally authorised human
 *            medicine with its EU/1/… marketing authorisation (MA) number), joined with EMA's medicines JSON data file
 *            (status, ATC code, EPAR). Search by MA number (EU/1/15/1024 or a pack's EU/1/15/1024/003), name,
 *            active substance or EMA product number. Neither has strengths or pack sizes.
 * No key or account is needed for any of them. Nothing about the user or the CRM is sent.
 */
export type LookupFields = Partial<Record<
  "name" | "material_id_type" | "material_id" | "manufacturer" | "dosage_form" | "pack_size" | "uom" | "description", string>>;
export type LookupChoice = { label: string; detail: string; fields: LookupFields };
export type LookupResult = { ok: true; source: string; sourceUrl: string; choices: LookupChoice[] } | { ok: false; error: string };

const TIMEOUT = 15_000;
const today = () => new Date().toISOString().slice(0, 10);
const title = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());

async function getJson<T>(url: string): Promise<{ status: number; data: T | null }> {
  const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), headers: { Accept: "application/json", "User-Agent": "CRM product lookup" }, cache: "no-store" });
  if (!r.ok) return { status: r.status, data: null };
  return { status: r.status, data: (await r.json()) as T };
}

/** openFDA dosage form wording → the CRM's dosage forms (others are title-cased and kept as typed). */
function dosageForm(fda: string) {
  const f = fda.toUpperCase().trim();
  const map: Record<string, string> = {
    "TABLET": "Tablet", "TABLET, FILM COATED": "Film-coated tablet", "CAPSULE": "Capsule", "SOLUTION": "Oral solution",
    "SUSPENSION": "Oral suspension", "SYRUP": "Syrup", "POWDER": "Powder", "GRANULE": "Granules", "INJECTION": "Injection",
    "INJECTION, SOLUTION": "Solution for injection", "INJECTION, POWDER, LYOPHILIZED, FOR SOLUTION": "Powder for injection",
    "INJECTION, POWDER, FOR SOLUTION": "Powder for injection", "CREAM": "Cream", "OINTMENT": "Ointment", "GEL": "Gel",
    "SOLUTION/ DROPS": "Eye drops", "SPRAY": "Nasal spray", "PATCH": "Patch", "SUPPOSITORY": "Suppository",
    "AEROSOL, METERED": "Inhaler", "POWDER, METERED": "Inhaler",
  };
  return map[f] ?? title(f.split(",")[0]);
}

/* ---------------- USA: openFDA NDC ---------------- */

/** An NDC as typed (with or without dashes, 10 or 11 digits) → the dashed forms openFDA stores. */
export function ndcCandidates(input: string): { packages: string[]; products: string[] } {
  const raw = input.trim();
  if (/^\d+-\d+-\d+$/.test(raw)) return { packages: [raw], products: [] };
  if (/^\d+-\d+$/.test(raw)) return { packages: [], products: [raw] };
  const d = raw.replace(/\D/g, "");
  const cut = (s: string, a: number, b: number) => [s.slice(0, a), s.slice(a, a + b), s.slice(a + b)].filter(Boolean).join("-");
  if (d.length === 10) return { packages: [cut(d, 4, 4), cut(d, 5, 3), cut(d, 5, 4)], products: [] };
  if (d.length === 11) {
    // 11-digit billing format (5-4-2): one segment carries a padding zero.
    const out: string[] = [];
    if (d[0] === "0") out.push(`${d.slice(1, 5)}-${d.slice(5, 9)}-${d.slice(9)}`);
    if (d[5] === "0") out.push(`${d.slice(0, 5)}-${d.slice(6, 9)}-${d.slice(9)}`);
    if (d[9] === "0") out.push(`${d.slice(0, 5)}-${d.slice(5, 9)}-${d.slice(10)}`);
    return { packages: out, products: [] };
  }
  if (d.length === 8) return { packages: [], products: [cut(d, 4, 4), `${d.slice(0, 5)}-${d.slice(5)}`] };
  if (d.length === 9) return { packages: [], products: [`${d.slice(0, 5)}-${d.slice(5)}`, `${d.slice(0, 4)}-${d.slice(4)}`] };
  return { packages: [], products: [] };
}

type FdaProduct = {
  product_ndc: string; brand_name?: string; generic_name?: string; labeler_name?: string; dosage_form?: string; route?: string[];
  product_type?: string; marketing_category?: string; application_number?: string;
  active_ingredients?: { name: string; strength: string }[];
  packaging?: FdaPackage[];
};

/** "1 BLISTER PACK in 1 CARTON (…) / 28 TABLET in 1 BLISTER PACK (…)" → "28 tablets" (units in one outer pack). */
export function packFromDescription(desc: string): string {
  const parts = desc.split("/").map((p) => p.trim()).filter(Boolean);
  let total = 1;
  let unit = "";
  for (const p of parts) {
    const m = p.match(/^([\d.]+)\s+([A-Z ,]+?)\s+in\s+/i);
    if (!m) continue;
    total *= Number(m[1]) || 1;
    unit = m[2].trim().toLowerCase();
  }
  if (!unit) return desc.replace(/\s*\([\d-]+\)/g, "").slice(0, 100);
  const n = Math.round(total * 1000) / 1000;
  // Plural on the noun, not the qualifier: "60 tablet, film coated" → "60 tablets, film coated".
  const [head, ...rest] = unit.split(",");
  const plural = n === 1 || /s$/.test(head) || /\b(ml|mg|g|l|kg|mcg)$/.test(head) ? head : `${head}s`;
  return `${n} ${[plural, ...rest].join(",")}`;
}

type FdaPackage = { package_ndc: string; description: string; sample?: boolean };

function fdaChoice(p: FdaProduct, pkg: FdaPackage | undefined): LookupChoice {
  const strength = (p.active_ingredients ?? []).map((a) => a.strength.replace(/\/1$/, "").toLowerCase()).join(" / ");
  const brand = title(p.brand_name ?? p.generic_name ?? "");
  const generic = (p.generic_name ?? "").toLowerCase();
  const form = dosageForm(p.dosage_form ?? "");
  const name = [brand, strength, generic && generic !== brand.toLowerCase() ? `(${generic})` : "", form.toLowerCase()].filter(Boolean).join(" ");
  const pack = pkg ? packFromDescription(pkg.description) : "";
  const description = [
    `Generic name: ${p.generic_name ?? "—"}`,
    `Active ingredients: ${(p.active_ingredients ?? []).map((a) => `${a.name} ${a.strength}`).join("; ") || "—"}`,
    p.route?.length ? `Route: ${p.route.join(", ")}` : "",
    p.product_type ? `Product type: ${p.product_type}` : "",
    p.marketing_category ? `Marketing category: ${p.marketing_category}${p.application_number ? ` (${p.application_number})` : ""}` : "",
    pkg ? `Package: ${pkg.description}` : "",
    `Source: openFDA NDC Directory, looked up ${today()}`,
  ].filter(Boolean).join("\n");
  return {
    label: `${name}${pkg ? ` · NDC ${pkg.package_ndc}` : ""}`,
    detail: [p.labeler_name, pack, pkg?.sample ? "sample pack" : ""].filter(Boolean).join(" · "),
    fields: {
      name, material_id_type: "NDC", ...(pkg ? { material_id: pkg.package_ndc } : {}), manufacturer: p.labeler_name ?? "",
      dosage_form: form, pack_size: pack, description,
    },
  };
}

/** Letters in what was typed: a product name rather than a number. */
const isName = (s: string) => /[a-z]/i.test(s);

export async function lookupNdc(input: string): Promise<LookupResult> {
  const byName = isName(input);
  const { packages, products } = byName ? { packages: [] as string[], products: [] as string[] } : ndcCandidates(input);
  let q: string;
  if (byName) {
    // Brand or generic name (whole words); a single word also matches as a word start, e.g. "vijo" finds Vijoice.
    const t = input.trim().replace(/["\\]/g, "").replace(/\s+/g, " ").slice(0, 80);
    if (t.length < 3) return { ok: false, error: "Type at least 3 letters of the product name." };
    const parts = [`brand_name:"${t}"`, `generic_name:"${t}"`];
    if (/^[a-z0-9-]+$/i.test(t)) parts.push(`brand_name:${t.toLowerCase()}*`, `generic_name:${t.toLowerCase()}*`);
    q = parts.map(encodeURIComponent).join("+");
  } else {
    if (!packages.length && !products.length) return { ok: false, error: "Enter an NDC (10 digits with or without dashes, e.g. 0078-1021-84, or 11 digits) or the product name." };
    q = [...packages.map((n) => `packaging.package_ndc:"${n}"`), ...products.map((n) => `product_ndc:"${n}"`)].join("+");
  }
  const key = process.env.OPENFDA_API_KEY?.trim();
  const url = `https://api.fda.gov/drug/ndc.json?search=${q}&limit=${byName ? 100 : 10}${key ? `&api_key=${encodeURIComponent(key)}` : ""}`;
  let res: Awaited<ReturnType<typeof getJson<{ results?: FdaProduct[] }>>>;
  try { res = await getJson<{ results?: FdaProduct[] }>(url); } catch { return { ok: false, error: "openFDA couldn't be reached just now. Try again in a minute." }; }
  if (res.status === 404 || !res.data?.results?.length) {
    return { ok: false, error: byName
      ? `No product named "${input.trim()}" in the FDA NDC Directory. Try the brand or generic name, or the NDC.`
      : `No product with NDC ${input.trim()} in the FDA NDC Directory. Check the number, or fill the details in by hand.` };
  }
  if (res.status === 429) return { ok: false, error: "openFDA's daily limit was reached. Add an OPENFDA_API_KEY on the server, or try again later." };
  const choices: LookupChoice[] = [];
  // By name: finished products only (bulk ingredients are raw material), brand names first.
  const found = byName
    ? res.data.results.filter((p) => !/BULK/i.test(p.product_type ?? "")).sort((a, b) => Number(!!b.brand_name) - Number(!!a.brand_name))
    : res.data.results;
  for (const p of found) {
    const pkgs = (p.packaging ?? []).filter((k) => !packages.length || packages.includes(k.package_ndc));
    if (!pkgs.length) choices.push(fdaChoice(p, undefined));
    for (const k of pkgs) choices.push(fdaChoice(p, k));
  }
  if (!choices.length) return { ok: false, error: `Only bulk ingredients match "${input.trim()}" in the FDA NDC Directory, no finished products.` };
  return { ok: true, source: "openFDA NDC Directory (USA)", sourceUrl: "https://open.fda.gov/apis/drug/ndc/", choices: choices.slice(0, byName ? 60 : 20) };
}

/* ---------------- Canada: Health Canada DPD ---------------- */

const DPD = "https://health-products.canada.ca/api/drug";
type DpdProduct = { drug_code: number; class_name: string; drug_identification_number: string; brand_name: string; descriptor: string; company_name: string };

export async function lookupDin(input: string): Promise<LookupResult> {
  const byName = isName(input);
  const din = input.replace(/\D/g, "");
  const name = input.trim().slice(0, 80);
  if (byName && name.length < 3) return { ok: false, error: "Type at least 3 letters of the brand name." };
  if (!byName && (din.length < 6 || din.length > 8)) return { ok: false, error: "Enter a DIN (8 digits, e.g. 02242705) or the brand name." };
  const padded = din.padStart(8, "0");
  try {
    const found = await getJson<DpdProduct[]>(byName
      ? `${DPD}/drugproduct/?brandname=${encodeURIComponent(name)}&lang=en&type=json`
      : `${DPD}/drugproduct/?din=${padded}&lang=en&type=json`);
    const list = (Array.isArray(found.data) ? found.data : []).filter((p) => !byName || p.class_name === "Human");
    if (!list.length) return { ok: false, error: byName ? `No product named "${name}" in Health Canada's Drug Product Database.` : `No product with DIN ${padded} in Health Canada's Drug Product Database.` };
    const choices: LookupChoice[] = [];
    for (const p of list.slice(0, byName ? 10 : 5)) {
      const q = `?id=${p.drug_code}&lang=en&type=json`;
      const [ai, form, route, pack, status, sched] = await Promise.all([
        getJson<{ ingredient_name: string; strength: string; strength_unit: string }[]>(`${DPD}/activeingredient/${q}`),
        getJson<{ pharmaceutical_form_name: string }[]>(`${DPD}/form/${q}`),
        getJson<{ route_of_administration_name: string }[]>(`${DPD}/route/${q}`),
        getJson<{ package_size: string; package_size_unit: string; package_type: string; product_information: string } | object[]>(`${DPD}/packaging/${q}`),
        getJson<{ status: string; original_market_date: string | null }>(`${DPD}/status/${q}`),
        getJson<{ schedule_name: string }[]>(`${DPD}/schedule/${q}`),
      ]);
      const ings = Array.isArray(ai.data) ? ai.data : [];
      const strength = ings.map((a) => `${a.strength} ${a.strength_unit}`.toLowerCase().trim()).join(" / ");
      const generic = ings.map((a) => a.ingredient_name.toLowerCase()).join(" + ");
      const formName = (Array.isArray(form.data) ? form.data : []).map((f) => f.pharmaceutical_form_name).join(", ");
      const pk = pack.data && !Array.isArray(pack.data) ? pack.data as { package_size: string; package_size_unit: string; package_type: string; product_information: string } : null;
      const packSize = pk ? [pk.package_size && `${pk.package_size} ${pk.package_size_unit}`.trim(), pk.package_type, pk.product_information].filter(Boolean).join(" · ") : "";
      const brand = title(p.brand_name);
      const name = [brand, strength, generic && generic !== brand.toLowerCase() ? `(${generic})` : "", formName.toLowerCase()].filter(Boolean).join(" ");
      const st = status.data as { status?: string; original_market_date?: string | null } | null;
      const description = [
        `Active ingredients: ${ings.map((a) => `${a.ingredient_name} ${a.strength} ${a.strength_unit}`).join("; ") || "—"}`,
        (Array.isArray(route.data) ? route.data : []).length ? `Route: ${(route.data as { route_of_administration_name: string }[]).map((r) => r.route_of_administration_name).join(", ")}` : "",
        st?.status ? `Status: ${st.status}${st.original_market_date ? ` (first marketed ${st.original_market_date})` : ""}` : "",
        (Array.isArray(sched.data) ? sched.data : []).length ? `Schedule: ${(sched.data as { schedule_name: string }[]).map((s) => s.schedule_name).join(", ")}` : "",
        `Class: ${p.class_name}`,
        `Source: Health Canada Drug Product Database, looked up ${today()}`,
      ].filter(Boolean).join("\n");
      choices.push({
        label: `${name} · DIN ${p.drug_identification_number}`,
        detail: [p.company_name, packSize, st?.status].filter(Boolean).join(" · "),
        fields: {
          name, material_id_type: "DIN", material_id: p.drug_identification_number, manufacturer: title(p.company_name),
          dosage_form: formName ? dosageForm(formName) : "", pack_size: packSize, description,
        },
      });
    }
    return { ok: true, source: "Health Canada Drug Product Database", sourceUrl: "https://health-products.canada.ca/api/documentation/dpd-documentation-en.html", choices };
  } catch {
    return { ok: false, error: "Health Canada's database couldn't be reached just now. Try again in a minute." };
  }
}

/* ---------------- EU: EMA medicines data ---------------- */

const EMA_URL = "https://www.ema.europa.eu/en/documents/report/medicines-output-medicines_json-report_en.json";
type EmaMedicine = {
  category: string; name_of_medicine: string; ema_product_number: string; medicine_status: string;
  international_non_proprietary_name_common_name: string; active_substance: string; atc_code_human: string;
  therapeutic_area_mesh: string; marketing_authorisation_developer_applicant_holder: string; marketing_authorisation_date: string;
  generic: string; biosimilar: string; orphan_medicine: string; medicine_url: string;
};
let emaCache: { at: number; rows: EmaMedicine[] } | null = null;

async function emaMedicines(): Promise<EmaMedicine[]> {
  // EMA rebuilds the file twice a day; keep it for 6 hours.
  if (emaCache && Date.now() - emaCache.at < 6 * 3600_000) return emaCache.rows;
  const r = await fetch(EMA_URL, { signal: AbortSignal.timeout(60_000), cache: "no-store" });
  if (!r.ok) throw new Error(`EMA ${r.status}`);
  const j = (await r.json()) as { data?: EmaMedicine[] };
  const rows = (j.data ?? []).filter((m) => m.category === "Human");
  emaCache = { at: Date.now(), rows };
  return rows;
}

/* ---------------- EU: Union Register (EU/1/… MA numbers) ---------------- */

const REGISTER_URL = "https://ec.europa.eu/health/documents/community-register/html/reg_hum_act.htm";
const registerPage = (id: string) => `https://ec.europa.eu/health/documents/community-register/html/h${id}.htm`;
type RegisterMedicine = { ma: string; id: string; name: string; inn: string; company: string };
let registerCache: { at: number; rows: RegisterMedicine[] } | null = null;

const unescapeHtml = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

/** Every authorised human medicine in the Union Register: the page carries them as a JSON array (`var dataSet = [...]`). */
async function registerMedicines(): Promise<RegisterMedicine[]> {
  if (registerCache && Date.now() - registerCache.at < 6 * 3600_000) return registerCache.rows;
  const r = await fetch(REGISTER_URL, { signal: AbortSignal.timeout(60_000), headers: { "User-Agent": "CRM product lookup" }, cache: "no-store" });
  if (!r.ok) throw new Error(`Union Register ${r.status}`);
  const html = await r.text();
  const m = html.match(/var dataSet\s*=\s*(\[[\s\S]*?\]);\s*\n/);
  if (!m) throw new Error("Union Register format changed");
  // The indications carry raw line breaks and tabs, which JSON doesn't allow inside strings.
  const data = JSON.parse(m[1].replace(/[\u0000-\u001f]/g, " ")) as { eu_num?: { display?: string; pre?: string; id?: string }; name?: string; inn?: string; company?: string }[];
  const rows = data
    .filter((x) => x.eu_num?.pre === "h" && x.eu_num.display && x.name)
    .map((x) => ({ ma: x.eu_num!.display!, id: x.eu_num!.id ?? "", name: unescapeHtml(x.name!), inn: unescapeHtml(x.inn ?? ""), company: unescapeHtml(x.company ?? "") }));
  registerCache = { at: Date.now(), rows };
  return rows;
}

/** "EU/1/15/1024", "eu 1 15 1024 003", "EU/1/15/1024/003" → { product: "EU/1/15/1024", pack: "EU/1/15/1024/003" | null }. */
export function parseEuMa(input: string): { product: string; pack: string | null } | null {
  const m = input.trim().match(/^EU[\s/.-]*([12])[\s/.-]+(\d{2})[\s/.-]+(\d{1,4})(?:[\s/.-]+(\d{1,3}))?$/i);
  if (!m) return null;
  const product = `EU/${m[1]}/${m[2]}/${Number(m[3])}`;
  return { product, pack: m[4] ? `${product}/${m[4].padStart(3, "0")}` : null };
}

export async function lookupEu(input: string): Promise<LookupResult> {
  const raw = input.trim(), q = raw.toLowerCase();
  const ma = parseEuMa(raw);
  if (!ma && q.length < 3) return { ok: false, error: "For EU products, type the MA number (e.g. EU/1/15/1024) or at least 3 letters of the medicine name or active substance." };
  if (ma && ma.product.startsWith("EU/2/")) return { ok: false, error: `${ma.product} is a veterinary medicine. Only human medicines can be looked up.` };

  // Both sources are downloaded once and kept for 6 hours. Either one alone is enough to answer.
  const [reg, ema] = await Promise.all([registerMedicines().catch(() => null), emaMedicines().catch(() => null)]);
  if (!reg && !ema) return { ok: false, error: "The EU registers (European Commission and EMA) couldn't be reached just now. Try again in a minute." };
  if (ma && !reg) return { ok: false, error: "The European Commission's Union Register couldn't be reached just now, so MA numbers can't be looked up. Try again in a minute, or search by name." };
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const emaByName = new Map((ema ?? []).map((m) => [key(m.name_of_medicine), m] as const));
  const regByName = new Map((reg ?? []).map((r) => [key(r.name), r] as const));

  type Hit = { reg: RegisterMedicine | null; ema: EmaMedicine | null };
  let hits: Hit[];
  if (ma) {
    const r = reg!.find((x) => x.ma === ma.product);
    if (!r) return { ok: false, error: `No authorised EU medicine has the MA number ${ma.product}. It may have been withdrawn, or it's a national authorisation (not in the EU registers).` };
    hits = [{ reg: r, ema: emaByName.get(key(r.name)) ?? null }];
  } else {
    const has = (...v: (string | undefined)[]) => v.some((x) => (x ?? "").toLowerCase().includes(q));
    const fromEma: Hit[] = (ema ?? [])
      .filter((m) => has(m.name_of_medicine, m.active_substance, m.international_non_proprietary_name_common_name, m.ema_product_number))
      .map((m) => ({ ema: m, reg: regByName.get(key(m.name_of_medicine)) ?? null }));
    const seen = new Set(fromEma.map((h) => key(h.ema!.name_of_medicine)));
    const fromReg: Hit[] = (reg ?? []).filter((r) => !seen.has(key(r.name)) && has(r.name, r.inn, r.ma)).map((r) => ({ reg: r, ema: null }));
    const authorised = (h: Hit) => Number(!!h.reg || h.ema?.medicine_status === "Authorised");
    const starts = (h: Hit) => Number((h.reg?.name ?? h.ema?.name_of_medicine ?? "").toLowerCase().startsWith(q));
    hits = [...fromEma, ...fromReg].sort((a, b) => authorised(b) - authorised(a) || starts(b) - starts(a)).slice(0, 15);
  }
  if (!hits.length) return { ok: false, error: `No centrally authorised EU medicine matches "${raw}". Nationally authorised products aren't in the EU registers.` };

  return {
    ok: true,
    source: reg ? "European Commission Union Register + European Medicines Agency" : "European Medicines Agency (centrally authorised medicines)",
    sourceUrl: reg ? "https://ec.europa.eu/health/documents/community-register/html/reg_hum_act.htm" : "https://www.ema.europa.eu/en/about-us/about-website/download-website-data-json-data-format",
    choices: hits.map(({ reg: r, ema: m }) => {
      const brand = r?.name ?? m!.name_of_medicine;
      const inn = (m?.international_non_proprietary_name_common_name || m?.active_substance || r?.inn || "").toLowerCase();
      const name = `${brand}${inn ? ` (${inn})` : ""}`;
      const holder = r?.company || m?.marketing_authorisation_developer_applicant_holder || "";
      // The pack number when one was typed, else the product's MA number (add the pack's /001, /002… yourself).
      const maNo = ma?.pack ?? r?.ma ?? "";
      return {
        label: name,
        detail: [maNo || "No EU/1/… number found", holder, m?.medicine_status ?? (r ? "Authorised" : "")].filter(Boolean).join(" · "),
        fields: {
          name, material_id_type: "EU MA", ...(maNo ? { material_id: maNo } : {}), manufacturer: holder,
          description: [
            `Active substance: ${m?.active_substance || r?.inn || "—"}`,
            maNo ? `EU MA number: ${maNo}${ma?.pack ? "" : " (product level; each pack adds /001, /002…)"}` : "",
            m?.atc_code_human ? `ATC code: ${m.atc_code_human}` : "",
            m?.therapeutic_area_mesh ? `Therapeutic area: ${m.therapeutic_area_mesh}` : "",
            m ? `EMA product number: ${m.ema_product_number} · Status: ${m.medicine_status}${m.marketing_authorisation_date ? ` (authorised ${m.marketing_authorisation_date})` : ""}` : "",
            m ? [m.generic === "Yes" && "Generic", m.biosimilar === "Yes" && "Biosimilar", m.orphan_medicine === "Yes" && "Orphan medicine"].filter(Boolean).join(", ") : "",
            r?.id ? `Union Register: ${registerPage(r.id)}` : "",
            m?.medicine_url ? `EPAR: ${m.medicine_url}` : "",
            `Source: ${[r && "EU Union Register", m && "EMA medicines data"].filter(Boolean).join(" and ")}, looked up ${today()}.`,
          ].filter(Boolean).join("\n"),
        },
      };
    }),
  };
}
