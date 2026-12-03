"use client";
import { useRef, useState, useTransition } from "react";
import { lookupProduct } from "@/lib/actions/product-lookup";
import type { LookupChoice, LookupFields } from "@/lib/product-lookup";
import { Button, Input, Notice } from "./ui";
import { HTS_SUGGEST_EVENT } from "./hts-field";

const MARKETS = [
  { v: "NDC", l: "USA (NDC)", hint: "NDC (e.g. 0078-1021-84) or product name (e.g. Vijoice)" },
  { v: "DIN", l: "Canada (DIN)", hint: "DIN (e.g. 02242705) or brand name (e.g. Aromasin)" },
  { v: "EU MA", l: "EU (EMA)", hint: "MA number (EU/1/15/1024), name or active substance, e.g. Piqray" },
];

const setNative = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
};

/** Put a looked-up value into the form field of that name (a drop-down picks the matching option, or "Other…" with the text). */
function fill(form: HTMLFormElement, name: string, value: string) {
  const el = form.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[name="${name}"]`);
  if (!el || !value) return;
  if (!(el instanceof HTMLSelectElement)) { setNative(el, value); return; }
  const opt = [...el.options].find((o) => o.value.toLowerCase() === value.toLowerCase() || o.text.toLowerCase() === value.toLowerCase());
  if (opt) { setNative(el, opt.value); return; }
  const other = [...el.options].find((o) => o.value === "__other__" || o.value === "__new__");
  if (!other) return;
  setNative(el, other.value);
  // The form then shows the "type your own" box; fill it once it's there.
  let tries = 10;
  const put = () => {
    const box = form.querySelector<HTMLInputElement>(`input[name="${name}__other"], input[name="${name}__new"]`);
    if (box) setNative(box, value); else if (tries-- > 0) setTimeout(put, 30);
  };
  put();
}

/**
 * On the product form: look a product up in the official register for its market and fill in the details
 * (title, NDC / DIN, manufacturer, dosage form, pack size, description). Lot, expiry, HTS code and prices stay as they are.
 */
export function ProductLookup() {
  const box = useRef<HTMLDivElement>(null);
  const [market, setMarket] = useState("NDC");
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ source: string; sourceUrl: string; choices: LookupChoice[] } | null>(null);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const [pending, start] = useTransition();
  const m = MARKETS.find((x) => x.v === market)!;

  const formOf = () => box.current?.closest("form") ?? null;
  const run = () => {
    // Start from what's already in the form: its number type and NDC / DIN.
    const form = formOf();
    let mk = market, text = q.trim();
    if (form && !text) {
      const type = (form.querySelector<HTMLSelectElement>('[name="material_id_type"]')?.value ?? "");
      const id = (form.querySelector<HTMLInputElement>('[name="material_id"]')?.value ?? "").trim();
      if (MARKETS.some((x) => x.v === type)) { mk = type; setMarket(type); }
      if (id) { text = id; setQ(id); }
    }
    setErr(""); setDone(""); setRes(null);
    start(async () => {
      const r = await lookupProduct(mk, text);
      if (!r.ok) setErr(r.error);
      else if (r.choices.length === 1) use(r.choices[0], r.source);
      else setRes(r);
    });
  };
  const use = (c: LookupChoice, source: string) => {
    const form = formOf();
    if (!form) return;
    const f: LookupFields = c.fields;
    // Number type first: it decides which number the form expects.
    for (const k of ["material_id_type", "material_id", "name", "manufacturer", "dosage_form", "pack_size", "uom", "description"] as const) {
      if (f[k]) fill(form, k, f[k]!);
    }
    setRes(null);
    // Let the HTS code field suggest a code (pop-up) once the filled-in values are in place.
    setTimeout(() => form.dispatchEvent(new Event(HTS_SUGGEST_EVENT)), 150);
    setDone(`Filled in from ${source}: ${c.label}. Check the details, add lot, expiry and prices, then save.`);
  };

  return (
    <div ref={box} className="rounded-lg border border-line bg-surface-2/60 p-3">
      <p className="text-sm font-medium">Fill in from the official register</p>
      <p className="mb-2 text-xs text-ink-2">USA: FDA NDC Directory · Canada: Health Canada Drug Product Database · EU: European Commission Union Register + EMA (centrally authorised medicines, by MA number or name).</p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-md border border-line bg-surface p-0.5 text-xs font-medium" role="radiogroup" aria-label="Market">
          {MARKETS.map((x) => (
            <button key={x.v} type="button" role="radio" aria-checked={market === x.v} onClick={() => { setMarket(x.v); setRes(null); setErr(""); }}
              className={`rounded px-2.5 py-1 ${market === x.v ? "bg-accent text-accent-ink" : "text-ink-2 hover:text-ink"}`}>{x.l}</button>
          ))}
        </div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={m.hint} aria-label={m.hint} className="min-w-56 flex-1"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); run(); } }} />
        <Button type="button" onClick={run} disabled={pending}>{pending ? "Looking up…" : "Look up"}</Button>
      </div>
      {!q && <p className="mt-1 text-xs text-ink-3">Leave it empty to use the NDC / DIN already typed in the form.</p>}
      {err && <div className="mt-2"><Notice tone="amber">{err}</Notice></div>}
      {done && <div className="mt-2"><Notice tone="green">{done}</Notice></div>}
      {res && (
        <div className="mt-2 rounded-md border border-line bg-surface">
          <p className="border-b border-line px-3 py-1.5 text-xs text-ink-2">{res.choices.length} found in <a href={res.sourceUrl} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">{res.source}</a>. Pick one:</p>
          <ul className="max-h-72 divide-y divide-line overflow-auto">
            {res.choices.map((c, i) => (
              <li key={i} className="flex items-center gap-3 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{c.label}</p><p className="truncate text-xs text-ink-3">{c.detail}</p></div>
                <Button type="button" size="sm" onClick={() => use(c, res.source)}>Use this</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
