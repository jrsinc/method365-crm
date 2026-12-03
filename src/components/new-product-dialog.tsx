"use client";
import { useEffect, useRef } from "react";

/** A product created in the "+ Add product" pop-up, with what a quote, order or opportunity line needs. */
export type SavedProduct = {
  id: string; name: string; number: string | null; sku: string | null; status: string; active: number;
  unit_price: number; unit_cost: number | null;
  material_id_type: string | null; material_id: string | null; manufacturer: string | null; lot_number: string | null; expiry: string | null;
  hts_code: string | null; uom: string | null; remark: string | null; pack_size: string | null;
};
const MSG = "m365:new-product";

/**
 * "+ Add product": the full New product form in a pop-up (the same form as Product Master → New product, with the
 * FDA / Health Canada / EMA lookup and the HTS code). When it's saved, `onSaved` gets the new product so the caller
 * can put it in its line or field.
 */
export function NewProductDialog({ name, onClose, onSaved }: { name: string | null; onClose: () => void; onSaved: (p: SavedProduct) => void }) {
  return name === null ? null : <Window name={name} onClose={onClose} onSaved={onSaved} />;
}

function Window({ name, onClose, onSaved }: { name: string; onClose: () => void; onSaved: (p: SavedProduct) => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const cb = useRef({ onClose, onSaved });
  useEffect(() => { cb.current = { onClose, onSaved }; });
  useEffect(() => {
    const d = dlg.current;
    if (d && !d.open) d.showModal();
    const on = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as { type?: string; product?: SavedProduct | null };
      if (m?.type !== MSG) return;
      if (m.product) cb.current.onSaved(m.product);
      cb.current.onClose();
    };
    window.addEventListener("message", on);
    return () => { window.removeEventListener("message", on); if (d?.open) d.close(); };
  }, []);
  return (
    <dialog ref={dlg} onClose={onClose} onCancel={onClose}
      className="m-auto h-[min(860px,calc(100dvh-32px))] w-[min(1040px,calc(100vw-32px))] rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/40">
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold">Add product</h2>
          <button type="button" onClick={onClose} className="rounded px-2 text-lg leading-none text-ink-3 hover:text-ink" aria-label="Close">×</button>
        </div>
        <iframe ref={frame} title="New product" src={`/popup/new-product?name=${encodeURIComponent(name)}`} className="min-h-0 w-full flex-1 border-0" />
      </div>
    </dialog>
  );
}

/** On the pop-up's last page: tell the page that opened it what was created (null: cancelled). */
export function PopupResult({ product }: { product: SavedProduct | null }) {
  useEffect(() => {
    if (window.parent !== window) window.parent.postMessage({ type: MSG, product }, location.origin);
  }, [product]);
  return null;
}
