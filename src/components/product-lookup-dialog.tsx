"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { createProductFromLookup, lookupProduct } from "@/lib/actions/product-lookup";
import type { ProductSummary } from "@/lib/product-create";
import { askPassword } from "./password-prompt";
import type { LookupChoice } from "@/lib/product-lookup";
import { Button, Input, Notice } from "./ui";

export const LOOKUP_MARKETS = [
  { v: "NDC", l: "USA (FDA)", hint: "NDC (e.g. 0078-1021-84) or product name" },
  { v: "DIN", l: "Canada", hint: "DIN (e.g. 02242705) or brand name" },
  { v: "EU MA", l: "EU (EMA)", hint: "MA number (EU/1/15/1024), name or active substance" },
];

/**
 * A small pop-up to find a product in the FDA NDC Directory, Health Canada's Drug Product Database or EMA's
 * medicines data, by number or name. Picking a result hands its details to `onPick`; the caller creates the
 * product or fills its form. Starts searching straight away when opened with a query.
 */
export function ProductLookupDialog(props: {
  open: boolean; query?: string; market?: string; onClose: () => void;
  onPick: (choice: LookupChoice, source: string) => void | Promise<void>; pickLabel?: string;
}) {
  // A fresh pop-up each time it opens, starting from what was typed in the page.
  return props.open ? <LookupWindow {...props} /> : null;
}

function LookupWindow({ query = "", market = "NDC", onClose, onPick, pickLabel = "Use this" }: {
  query?: string; market?: string; onClose: () => void;
  onPick: (choice: LookupChoice, source: string) => void | Promise<void>; pickLabel?: string;
}) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [mk, setMk] = useState(market);
  const [q, setQ] = useState(query);
  const [res, setRes] = useState<{ source: string; choices: LookupChoice[] } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [pending, start] = useTransition();

  const run = (m = mk, text = q) => {
    if (!text.trim()) { setErr("Type a number or a product name."); return; }
    setErr(""); setRes(null);
    start(async () => {
      const r = await lookupProduct(m, text);
      if (r.ok) setRes({ source: r.source, choices: r.choices }); else setErr(r.error);
    });
  };

  // Show it as a modal window, and search straight away for what was typed in the page.
  useEffect(() => {
    const d = dlg.current;
    if (d && !d.open) d.showModal();
    if (query.trim().length >= 3) {
      start(async () => {
        const r = await lookupProduct(market, query);
        if (r.ok) setRes({ source: r.source, choices: r.choices }); else setErr(r.error);
      });
    }
    return () => { if (d?.open) d.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const m = LOOKUP_MARKETS.find((x) => x.v === mk) ?? LOOKUP_MARKETS[0];
  return (
    <dialog ref={dlg} onClose={onClose} onCancel={onClose}
      className="m-auto w-[min(640px,calc(100vw-32px))] rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/40">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">Find the product in the official register</h2>
        <button type="button" onClick={onClose} className="rounded px-2 text-lg leading-none text-ink-3 hover:text-ink" aria-label="Close">×</button>
      </div>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-md border border-line p-0.5 text-xs font-medium" role="radiogroup" aria-label="Market">
            {LOOKUP_MARKETS.map((x) => (
              <button key={x.v} type="button" role="radio" aria-checked={mk === x.v} onClick={() => { setMk(x.v); setRes(null); setErr(""); }}
                className={`rounded px-2.5 py-1 ${mk === x.v ? "bg-accent text-accent-ink" : "text-ink-2 hover:text-ink"}`}>{x.l}</button>
            ))}
          </div>
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={m.hint} aria-label={m.hint} className="min-w-48 flex-1"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); run(); } }} />
          <Button type="button" onClick={() => run()} disabled={pending}>{pending ? "Searching…" : "Look up"}</Button>
        </div>
        {err && <Notice tone="amber">{err}</Notice>}
        {busy && <Notice tone="green">{busy}</Notice>}
        {res && (
          <div className="rounded-md border border-line">
            <p className="border-b border-line px-3 py-1.5 text-xs text-ink-2">{res.choices.length} found in {res.source}. Pick the exact pack:</p>
            <ul className="max-h-80 divide-y divide-line overflow-auto">
              {res.choices.map((c, i) => (
                <li key={i} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <div className="min-w-0 flex-1"><p className="truncate font-medium">{c.label}</p><p className="truncate text-xs text-ink-3">{c.detail}</p></div>
                  <Button type="button" size="sm" variant="primary" disabled={!!busy} onClick={async () => {
                    setBusy("Adding…");
                    try { await onPick(c, res.source); } finally { setBusy(""); }
                  }}>{pickLabel}</Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-ink-3">USA: FDA NDC Directory · Canada: Health Canada Drug Product Database · EU: European Commission Union Register + EMA (centrally authorised medicines). The HTS code is suggested from hts.usitc.gov.</p>
      </div>
    </dialog>
  );
}

/**
 * After a pick in the pop-up (which must be closed first, so the password box can show): ask for the password and
 * create the product, or reuse the one that already has this NDC / DIN. Returns the product, or an error message.
 */
export async function createFromRegister(choice: LookupChoice, origin: string): Promise<{ product: ProductSummary; existing: boolean } | { error: string } | null> {
  const pw = await askPassword(`Enter your password to add "${choice.fields.name ?? "this product"}" to the Product Master.`);
  if (!pw) return null;
  const r = await createProductFromLookup(choice.fields, pw, origin);
  return r.ok ? { product: r.product, existing: r.existing } : { error: r.error };
}
