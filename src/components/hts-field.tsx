"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { htsSearch, htsSuggestions, htsVerify } from "@/lib/actions/hts";
import type { HtsLine, HtsSuggestion, HtsVerify } from "@/lib/hts";
import { Button, Input, Notice } from "./ui";

/** Fired on a product form after the register lookup filled it in: suggest an HTS code if none is set. */
export const HTS_SUGGEST_EVENT = "hts:suggest";

type Product = { name: string; description: string; dosage_form: string };
function productOf(el: HTMLElement | null): Product {
  const form = el?.closest("form");
  const val = (n: string) => (form?.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[name="${n}"]`)?.value ?? "").trim();
  return { name: val("name"), description: val("description"), dosage_form: val("dosage_form") };
}

/**
 * The product's HTS code: type it (it's checked against the USITC schedule and the product's active substance, with a
 * "matches" / "doesn't match" message), or pick it in the pop-up, which suggests codes from hts.usitc.gov.
 */
export function HtsField({ common, defaultValue }: { common: Record<string, unknown> & { id: string; name: string }; defaultValue: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [check, setCheck] = useState<HtsVerify | null>(null);
  const [checking, startCheck] = useTransition();
  // The pop-up, with the product details read from the form when it opened.
  const [open, setOpen] = useState<Product | null>(null);
  const openFinder = () => setOpen(productOf(box.current));
  const typed = useRef(false);

  // Check a typed code shortly after typing stops.
  useEffect(() => {
    if (!typed.current) return;
    const code = value.trim();
    if (!code) return;
    const t = setTimeout(() => startCheck(async () => setCheck(await htsVerify(code, productOf(box.current)))), 700);
    return () => clearTimeout(t);
  }, [value]);

  // After the register lookup fills the form: open the pop-up when there's no HTS code yet.
  useEffect(() => {
    const form = box.current?.closest("form");
    if (!form) return;
    const on = () => { const cur = form.querySelector<HTMLInputElement>(`[name="${common.name}"]`)?.value.trim(); if (!cur) setOpen(productOf(form)); };
    form.addEventListener(HTS_SUGGEST_EVENT, on);
    return () => form.removeEventListener(HTS_SUGGEST_EVENT, on);
  }, [common.name]);

  const tone = !check ? null : check.status === "match" ? "green" : check.status === "exists" ? "green" : check.status === "error" ? "amber" : "red";
  return (
    <div ref={box}>
      <div className="flex gap-2">
        <Input {...common} value={value} placeholder="e.g. 3004.90.92.04" autoComplete="off"
          onChange={(e) => { typed.current = true; setValue(e.target.value); if (!e.target.value.trim()) setCheck(null); }} />
        <Button type="button" size="sm" onClick={openFinder} title="Find the HTS code on hts.usitc.gov">🔎 Find</Button>
      </div>
      {checking && <p className="mt-1 text-xs text-ink-3">Checking with hts.usitc.gov…</p>}
      {!checking && check && tone && (
        <div className="mt-1.5" role="status">
          <Notice tone={tone}>
            <span className="font-medium">{check.status === "match" ? "✓ Match. " : check.status === "exists" ? "✓ Valid code. " : check.status === "differs" ? "⚠ Not a match. " : check.status === "error" ? "" : "✗ Not found. "}</span>
            {check.message}
            {check.status === "differs" && check.suggested?.[0] && (
              <button type="button" className="ml-1 font-medium underline" onClick={() => { typed.current = true; setValue(check.suggested![0].code); }}>Use {check.suggested[0].code}</button>
            )}
          </Notice>
        </div>
      )}
      {open && (
        <HtsWindow product={open} onClose={() => setOpen(null)}
          onPick={(l) => { setOpen(null); typed.current = true; setValue(l.code); }} />
      )}
    </div>
  );
}

function HtsWindow({ product, onClose, onPick }: { product: Product; onClose: () => void; onPick: (l: HtsLine) => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [lines, setLines] = useState<(HtsLine | HtsSuggestion)[] | null>(null);
  const [title, setTitle] = useState("");
  const hasProduct = !!(product.name || product.description);
  const [err, setErr] = useState(hasProduct ? "" : "Type the product title first, or search the schedule below.");
  const [pending, start] = useTransition();

  useEffect(() => {
    const d = dlg.current;
    if (d && !d.open) d.showModal();
    if (hasProduct) {
      start(async () => {
        const r = await htsSuggestions(product);
        if (!r.ok) { setErr(r.error); return; }
        setLines(r.lines);
        setTitle(r.lines.length ? `Suggested for ${product.name || "this product"} (from its active substance):` : "");
        if (!r.lines.length) setErr(`No HTS line names the active substance of ${product.name || "this product"}. Search by substance group (e.g. "antibiotic", "cardiovascular", "monoclonal") or by code, e.g. 3004.90.92.`);
      });
    }
    return () => { if (d?.open) d.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = () => {
    if (q.trim().length < 3) { setErr("Type at least 3 letters or a code."); return; }
    setErr("");
    start(async () => {
      const r = await htsSearch(q);
      if (!r.ok) { setErr(r.error); return; }
      setLines(r.lines);
      setTitle(r.lines.length ? `${r.lines.length} found for "${q.trim()}":` : "");
      if (!r.lines.length) setErr(`Nothing in the schedule matches "${q.trim()}".`);
    });
  };

  return (
    <dialog ref={dlg} onClose={onClose} onCancel={onClose}
      className="m-auto w-[min(680px,calc(100vw-32px))] rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/40">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">HTS code from hts.usitc.gov</h2>
        <button type="button" onClick={onClose} className="rounded px-2 text-lg leading-none text-ink-3 hover:text-ink" aria-label="Close">×</button>
      </div>
      <div className="space-y-3 p-4">
        <div className="flex gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: substance, group or code (e.g. insulin, 3004.90.92)" aria-label="Search the HTS schedule"
            className="flex-1" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); run(); } }} />
          <Button type="button" onClick={run} disabled={pending}>{pending ? "Searching…" : "Search"}</Button>
        </div>
        {pending && !lines && <p className="text-xs text-ink-3">Looking up HTS codes…</p>}
        {err && <Notice tone="amber">{err}</Notice>}
        {lines && lines.length > 0 && (
          <div className="rounded-md border border-line">
            {title && <p className="border-b border-line px-3 py-1.5 text-xs text-ink-2">{title}</p>}
            <ul className="max-h-80 divide-y divide-line overflow-auto">
              {lines.map((l) => (
                <li key={l.code} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium tabular-nums">{l.code} <span className="font-normal text-ink-2">· {l.description}</span></p>
                    <p className="text-xs text-ink-3">{l.path}</p>
                    <p className="text-xs text-ink-3">
                      {"why" in l && <span className={l.exact ? "font-medium text-ink-2" : ""}>{l.why} · </span>}
                      Duty: {l.duty || "—"}{l.units ? ` · Unit: ${l.units}` : ""}{!l.statistical ? " · Customs usually needs the 10-digit code" : ""}
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="primary" onClick={() => onPick(l)}>Use</Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-ink-3">Source: US Harmonized Tariff Schedule, <a href="https://hts.usitc.gov/" target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">hts.usitc.gov</a>. Suggestions match the active substance; confirm the classification before shipping.</p>
      </div>
    </dialog>
  );
}
