"use client";
import { useId, useMemo, useRef, useState } from "react";
import { Input } from "./ui";

export type SearchableProduct = {
  id: string; name: string; sku?: string | null; material_id?: string | null; number?: string | null;
  status?: string | null; active?: number | null;
};

const bare = (s: string) => s.toLowerCase().replace(/[\s\-./]/g, "");

/**
 * Type a product's name, NDC / DIN or Material ID, then pick it from the list (click, or arrow keys and Enter).
 * Picking calls `onPick` straight away and clears the box, ready for the next product.
 * With `onCreate`, the list ends with "+ Add product “…”" for what was typed (the New product pop-up), unless a product has exactly that name.
 */
export function ProductSearch<P extends SearchableProduct>({
  products, onPick, placeholder = "Type a product name, NDC or Material ID…", id, disabled, isPickable = (p) => (p.status ? p.status === "Active" : p.active !== 0),
  onCreate, createLabel = (t) => `+ Add product “${t}”`, onLookup,
}: {
  products: P[]; onPick: (p: P) => void; placeholder?: string; id?: string; disabled?: boolean;
  isPickable?: (p: P) => boolean; onCreate?: (query: string) => void; createLabel?: (query: string) => string;
  /** "Look up … in FDA / Health Canada / EMA": opens the register pop-up with what was typed. */
  onLookup?: (query: string) => void;
}) {
  const auto = useId();
  const listId = `${id ?? auto}-list`;
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const b = bare(t);
    const hit = (p: P) =>
      p.name.toLowerCase().includes(t) || (p.number ?? "").toLowerCase().includes(t) ||
      (!!b && bare(p.material_id ?? "").includes(b));
    // Names that start with what was typed come first.
    return products.filter(hit).sort((a, c) => Number(c.name.toLowerCase().startsWith(t)) - Number(a.name.toLowerCase().startsWith(t))).slice(0, 30);
  }, [products, q]);

  const pick = (p: P) => {
    if (!isPickable(p)) return;
    onPick(p);
    setQ("");
    setOpen(false);
    setHi(0);
    box.current?.focus();
  };
  const typed = q.trim();
  // "+ Add product" is always offered for what was typed, whether a product matches or not.
  const canCreate = !!onCreate && !!typed;
  // After the products: "Look up in the register" (when offered), then "+ Add as a new …".
  const extras: { key: string; label: string; run: () => void }[] = [];
  const done = () => { setQ(""); setOpen(false); setHi(0); };
  if (onLookup && typed) extras.push({ key: "lookup", label: `🔎 Look up “${typed}” in FDA / Health Canada / EMA`, run: () => { onLookup(typed); done(); } });
  if (canCreate) extras.push({ key: "create", label: createLabel(typed), run: () => { onCreate!(typed); done(); } });
  const last = matches.length - 1 + extras.length;
  const show = open && typed.length > 0;

  return (
    <div className="relative">
      <Input
        ref={box} id={id} type="search" role="combobox" aria-expanded={show} aria-controls={listId} aria-autocomplete="list"
        autoComplete="off" placeholder={placeholder} value={q} disabled={disabled}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, last)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === "Enter") {
            e.preventDefault();
            if (!show) return;
            if (matches[hi]) pick(matches[hi]);
            else extras[hi - matches.length]?.run();
          }
          else if (e.key === "Escape") setOpen(false);
        }}
        className="w-full"
      />
      {show && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-auto rounded-md border border-line bg-surface py-1 text-sm shadow-lg">
          {matches.map((p, i) => {
            const ok = isPickable(p);
            return (
              <li
                key={p.id} role="option" aria-selected={i === hi} aria-disabled={!ok}
                onMouseDown={(e) => { e.preventDefault(); pick(p); }}
                onMouseEnter={() => setHi(i)}
                className={`px-3 py-1.5 ${ok ? "cursor-pointer" : "cursor-not-allowed opacity-50"} ${i === hi ? "bg-surface-2" : ""}`}
              >
                <span className="font-medium">{p.name}</span>
                {!ok && <span className="ml-2 text-xs text-ink-3">({p.status ?? "inactive"})</span>}
                <span className="block text-xs text-ink-3">{[p.material_id, p.number].filter(Boolean).join(" · ")}</span>
              </li>
            );
          })}
          {matches.length === 0 && <li className="px-3 pb-1 pt-2 text-xs text-ink-3">No product matches “{typed}”.</li>}
          {extras.map((x, k) => {
            const i = matches.length + k;
            return (
              <li
                key={x.key} role="option" aria-selected={hi === i}
                onMouseDown={(e) => { e.preventDefault(); x.run(); }}
                onMouseEnter={() => setHi(i)}
                className={`cursor-pointer px-3 py-2 font-medium text-accent ${k === 0 ? "border-t border-line" : ""} ${hi === i ? "bg-surface-2" : ""}`}
              >
                {x.label}
              </li>
            );
          })}
          {matches.length === 0 && !extras.length && <li className="px-3 pb-2 text-xs text-ink-3">Check the spelling, or search by NDC or Material ID.</li>}
        </ul>
      )}
    </div>
  );
}
