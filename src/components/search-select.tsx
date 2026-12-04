"use client";
import { Children, isValidElement, useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";

type Opt = { value: string; label: string; disabled: boolean; group: string | null; create?: string };

/** The "+ Add new …" / "Other (type your own)…" choices (NEW_REF / OTHER_REF in resources.ts): picking one shows a box for the new name. */
const CREATE_VALUES = new Set(["__new__", "__other__"]);
/**
 * "+ Add product" (ADD_PRODUCT): always at the end of the list, whether the typed text matches a product or not. Picking it
 * opens the New product pop-up; what was typed is passed along in the select's data-typed attribute.
 */
export const ADD_PRODUCT = "__add_product__";

const textOf = (n: ReactNode): string =>
  n == null || typeof n === "boolean" ? "" : typeof n === "string" || typeof n === "number" ? String(n)
    : Array.isArray(n) ? n.map(textOf).join("")
    : isValidElement<{ children?: ReactNode }>(n) ? textOf(n.props.children) : "";

/** The <option>s inside the children (also inside fragments, arrays and <optgroup>s), in order. */
function readOptions(children: ReactNode, group: string | null = null, out: Opt[] = []): Opt[] {
  Children.forEach(children, (c) => {
    if (!isValidElement<{ value?: unknown; children?: ReactNode; disabled?: boolean; label?: string }>(c)) return;
    if (c.type === "option") {
      const label = textOf(c.props.children);
      out.push({ value: c.props.value != null ? String(c.props.value) : label, label, disabled: !!c.props.disabled, group });
    } else if (c.type === "optgroup") readOptions(c.props.children, c.props.label ?? null, out);
    else readOptions(c.props.children, group, out);
  });
  return out;
}

const bare = (s: string) => s.toLowerCase().replace(/[\s\-./]/g, "");

/** After "+ Create …" is picked, fill the new-name box the form shows next to this drop-down (name__new / name__other). */
function fillNewName(select: HTMLSelectElement, text: string, tries = 10) {
  const scope = select.closest("div.space-y-1\\.5") ?? select.form ?? document;
  const box = scope.querySelector<HTMLInputElement>(`input[name="${CSS.escape(select.name)}__new"], input[name="${CSS.escape(select.name)}__other"]`);
  if (!box) { if (tries > 0) setTimeout(() => fillNewName(select, text, tries - 1), 30); return; }
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(box, text);
  box.dispatchEvent(new Event("input", { bubbles: true }));
  box.focus();
}

/**
 * A drop-down you can type in: click to see every option, or type to see only the ones that match
 * (arrow keys and Enter, or click). A hidden native <select> keeps the value, so forms, `required`,
 * `onChange` and server actions work exactly as with a plain select.
 */
export function SearchSelect({ className, children, id, value, defaultValue, onChange, disabled, "aria-label": ariaLabel, ...rest }: ComponentProps<"select">) {
  const options = useMemo(() => readOptions(children), [children]);
  const controlled = value !== undefined;
  const first = options.find((o) => !o.disabled)?.value ?? "";
  const [inner, setInner] = useState(() => (defaultValue != null ? String(defaultValue) : first));
  const current = controlled ? String(value ?? "") : inner;
  const selected = options.find((o) => o.value === current);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const native = useRef<HTMLSelectElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const auto = useId();
  const listId = `${id ?? auto}-options`;

  const createOpt = options.find((o) => CREATE_VALUES.has(o.value) && !o.disabled);
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    const add = options.find((o) => o.value === ADD_PRODUCT);
    const addOpt = add ? [{ ...add, group: null, label: q.trim() ? `+ Add product “${q.trim()}”` : "+ Add product…" }] : [];
    if (!t) return [...options.filter((o) => o.value !== ADD_PRODUCT), ...addOpt];
    const b = bare(t);
    const found = options.filter((o) => !CREATE_VALUES.has(o.value) && o.value !== ADD_PRODUCT &&
      (o.label.toLowerCase().includes(t) || (b && bare(o.label).includes(b)) || (o.group ?? "").toLowerCase().includes(t)));
    // Not in the list (no exact match): offer to create what was typed, when this drop-down allows adding.
    const exact = found.some((o) => o.label.trim().toLowerCase() === t);
    if (addOpt.length) return [...found, ...addOpt];
    return createOpt && !exact ? [...found, { ...createOpt, group: null, create: q.trim(), label: `+ Create “${q.trim()}”` }] : found;
  }, [options, q, createOpt]);

  const pick = (o: Opt) => {
    if (o.disabled) return;
    const el = native.current;
    if (el) {
      // "+ Add product": the pop-up starts with what was typed as the product title.
      if (o.value === ADD_PRODUCT) el.dataset.typed = q.trim();
      // Set the real select and fire its change event, so React's onChange (and any form logic) runs as usual.
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(el, o.value);
      el.dispatchEvent(new Event("change", { bubbles: true }));
      // "+ Create …": the form then shows its new-name box; put what was typed in it.
      if (o.create) fillNewName(el, o.create);
    }
    setOpen(false);
    setQ("");
  };
  const openList = () => {
    if (disabled) return;
    setOpen(true);
    setQ("");
    setHi(Math.max(0, options.findIndex((o) => o.value === current)));
  };
  const auto_w = /(^|\s)w-auto(\s|$)/.test(className ?? "");
  const longest = options.reduce((m, o) => Math.max(m, o.label.length), 4);

  return (
    <div className={`relative ${auto_w ? "inline-block" : "block min-w-0"}`}>
      <select
        {...rest} ref={native} value={current} disabled={disabled} tabIndex={-1} aria-hidden
        onChange={(e) => { if (!controlled) setInner(e.target.value); onChange?.(e); }}
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      >
        {children}
      </select>
      <input
        ref={box} id={id} type="text" role="combobox" aria-label={ariaLabel} aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        autoComplete="off" disabled={disabled} size={auto_w ? Math.min(40, longest + 3) : undefined}
        value={open ? q : selected?.label ?? ""}
        placeholder={open ? (selected?.label || "Type to search…") : "Select…"}
        onFocus={openList}
        onClick={() => { if (!open) openList(); }}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
        onBlur={() => setTimeout(() => { setOpen(false); setQ(""); }, 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); if (!open) openList(); else setHi((h) => Math.min(h + 1, matches.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === "Enter") { if (open) { e.preventDefault(); if (matches[hi]) pick(matches[hi]); } }
          else if (e.key === "Escape") { setOpen(false); setQ(""); }
          else if (e.key === "Tab" && open && q && matches[hi]) pick(matches[hi]);
        }}
        className={`${className ?? ""} cursor-pointer pr-8 text-left`}
      />
      <span aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-ink-3">▾</span>
      {open && (
        <ul id={listId} role="listbox" className="absolute left-0 z-40 mt-1 max-h-72 w-max min-w-full max-w-[min(32rem,90vw)] overflow-auto rounded-md border border-line bg-surface py-1 text-sm shadow-lg">
          {matches.map((o, i) => (
            <li key={`${o.group ?? ""}|${o.value}|${i}`}>
              {o.group && o.group !== matches[i - 1]?.group && (
                <p className="px-3 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-wide text-ink-3">{o.group}</p>
              )}
              <div
                role="option" aria-selected={o.value === current} aria-disabled={o.disabled}
                onMouseDown={(e) => { e.preventDefault(); pick(o); }}
                onMouseEnter={() => setHi(i)}
                className={`truncate px-3 py-1.5 ${o.disabled ? "cursor-not-allowed text-ink-3" : "cursor-pointer"} ${i === hi ? "bg-surface-2" : ""} ${o.value === current || o.create || o.value === ADD_PRODUCT ? "font-medium text-accent" : ""} ${o.create || o.value === ADD_PRODUCT ? "border-t border-line" : ""}`}
              >
                {o.label || " "}
              </div>
            </li>
          ))}
          {matches.length === 0 && <li className="px-3 py-2 text-ink-3">No match for “{q.trim()}”</li>}
          {q.trim() && matches.length === 1 && matches[0].create && <li className="px-3 pb-2 text-xs text-ink-3">Not in the list yet. It&apos;s added when you save.</li>}
        </ul>
      )}
    </div>
  );
}
