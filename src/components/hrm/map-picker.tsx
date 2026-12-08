"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Input } from "../ui";
import { addressAt, findPlaces, type Place } from "@/lib/actions/hrm";

type LL = { lat: number; lng: number };
const TILE = 256;
const clampLat = (lat: number) => Math.max(-85, Math.min(85, lat));
/** Web Mercator: degrees ⇄ world pixels at zoom z. */
const toPx = ({ lat, lng }: LL, z: number) => {
  const s = TILE * 2 ** z, r = (clampLat(lat) * Math.PI) / 180;
  return { x: ((lng + 180) / 360) * s, y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * s };
};
const toLL = (x: number, y: number, z: number): LL => {
  const s = TILE * 2 ** z, n = Math.PI - (2 * Math.PI * y) / s;
  return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lng: ((((x / s) * 360 - 180) + 540) % 360) - 180 };
};

/**
 * Pop-up map to set a work location: search an address, pick a result, then click or drag on the map
 * to put the pin exactly on the entrance. Shows the check-in radius around the pin.
 */
export function MapPicker({ open, start, radius, address, onClose, onPick }: {
  open: boolean; start: LL | null; radius: number; address: string;
  onClose: () => void; onPick: (p: LL, address: string | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 380 });
  const [center, setCenter] = useState<LL>(start ?? { lat: 20, lng: 0 });
  const [zoom, setZoom] = useState(start ? 17 : 2);
  const [pin, setPin] = useState<LL | null>(start);
  const [q, setQ] = useState(address);
  const [results, setResults] = useState<Place[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ x: number; y: number; c: { x: number; y: number }; moved: boolean } | null>(null);

  useEffect(() => {
    if (!open) return;
    setCenter(start ?? { lat: 20, lng: 0 }); setZoom(start ? 17 : 2); setPin(start); setQ(address); setResults([]); setMsg(null);
    // Only when the pop-up opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open || !box.current) return;
    const el = box.current;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { ro.disconnect(); window.removeEventListener("keydown", onKey); };
  }, [open, onClose]);
  useEffect(() => {
    // Wheel zoom needs a non-passive listener so the page doesn't scroll.
    const el = box.current;
    if (!open || !el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); setZoom((z) => Math.max(2, Math.min(19, z + (e.deltaY < 0 ? 1 : -1)))); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [open]);

  if (!open) return null;

  const c = toPx(center, zoom);
  const left = c.x - size.w / 2, top = c.y - size.h / 2;
  const n = 2 ** zoom;
  const tiles: { key: string; src: string; x: number; y: number }[] = [];
  for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size.h) / TILE); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size.w) / TILE); tx++) {
      const wx = ((tx % n) + n) % n;
      tiles.push({ key: `${zoom}/${tx}/${ty}`, src: `https://tile.openstreetmap.org/${zoom}/${wx}/${ty}.png`, x: tx * TILE - left, y: ty * TILE - top });
    }
  }
  const pinPx = pin ? (() => { const p = toPx(pin, zoom); return { x: p.x - left, y: p.y - top }; })() : null;
  const mPerPx = pin ? (156543.03392 * Math.cos((pin.lat * Math.PI) / 180)) / n : 1;
  const rPx = radius / mPerPx;

  const search = async () => {
    setBusy(true); setMsg("Searching…"); setResults([]);
    const r = await findPlaces(q).catch(() => ({ places: [] as Place[], error: "Search failed. Try again." }));
    setBusy(false);
    setResults(r.places);
    setMsg(r.error ?? (r.places.length > 1 ? "Pick the right place, then click on the map to move the pin exactly." : "Found it. Click on the map to move the pin exactly if needed."));
    if (r.places[0]) go(r.places[0]);
  };
  const go = (p: Place) => { const ll = { lat: p.lat, lng: p.lng }; setPin(ll); setCenter(ll); setZoom(17); };

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-3" role="dialog" aria-modal="true" aria-label="Find the location on the map" onClick={onClose}>
      <div className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h2 className="font-semibold">Find the location on the map</h2>
          <button type="button" onClick={onClose} className="rounded px-2 text-lg text-ink-2 hover:bg-surface-2" aria-label="Close">×</button>
        </div>
        <div className="space-y-2 p-3">
          <div className="flex gap-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type the address, e.g. 12 Park Street, Mumbai" aria-label="Address to find" autoFocus onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!busy && q.trim().length >= 3) void search(); } }} />
            <Button type="button" variant="primary" onClick={() => void search()} disabled={busy || q.trim().length < 3}>{busy ? "Searching…" : "Search"}</Button>
          </div>
          {results.length > 1 && (
            <ul className="max-h-28 overflow-y-auto rounded-md border border-line text-sm">
              {results.map((p, i) => (
                <li key={i}><button type="button" onClick={() => go(p)} className="block w-full truncate px-3 py-1.5 text-left hover:bg-surface-2" title={p.label}>{p.label}</button></li>
              ))}
            </ul>
          )}
          {msg && <p className="text-xs text-ink-2" role="status">{msg}</p>}
        </div>
        <div ref={box} className="relative h-[380px] max-h-[55dvh] cursor-crosshair touch-none select-none overflow-hidden bg-sky-100 dark:bg-slate-800"
          onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, c, moved: false }; }}
          onPointerMove={(e) => {
            const d = drag.current; if (!d) return;
            const dx = e.clientX - d.x, dy = e.clientY - d.y;
            if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
            if (d.moved) setCenter(toLL(d.c.x - dx, d.c.y - dy, zoom));
          }}
          onPointerUp={(e) => {
            const d = drag.current; drag.current = null;
            if (!d || d.moved || !box.current) return;
            const r = box.current.getBoundingClientRect();
            setPin(toLL(left + e.clientX - r.left, top + e.clientY - r.top, zoom));
          }}>
          {tiles.map((t) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={t.key} src={t.src} alt="" draggable={false} width={TILE} height={TILE} className="pointer-events-none absolute max-w-none" style={{ left: t.x, top: t.y }} />
          ))}
          {pinPx && (
            <>
              <div className="pointer-events-none absolute rounded-full border-2 border-accent bg-accent/15" style={{ left: pinPx.x - rPx, top: pinPx.y - rPx, width: rPx * 2, height: rPx * 2 }} />
              <svg className="pointer-events-none absolute drop-shadow" style={{ left: pinPx.x - 14, top: pinPx.y - 36 }} width="28" height="36" viewBox="0 0 28 36" aria-hidden>
                <path d="M14 0C6.3 0 0 6.3 0 14c0 10.5 14 22 14 22s14-11.5 14-22C28 6.3 21.7 0 14 0z" fill="#e11d48" />
                <circle cx="14" cy="14" r="5.5" fill="#fff" />
              </svg>
            </>
          )}
          <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-md border border-line bg-surface shadow" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
            <button type="button" className="px-2.5 py-1 text-lg leading-none hover:bg-surface-2" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(19, z + 1))}>+</button>
            <button type="button" className="border-t border-line px-2.5 py-1 text-lg leading-none hover:bg-surface-2" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(2, z - 1))}>−</button>
          </div>
          <p className="pointer-events-none absolute bottom-0 right-0 bg-white/80 px-1.5 text-[10px] text-slate-700">© OpenStreetMap contributors</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5">
          <p className="text-xs text-ink-2">{pin ? `Pin: ${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)} · circle = ${radius} m check-in radius` : "Search for the address, or click on the map to drop the pin."}</p>
          <div className="flex gap-2">
            <Button type="button" onClick={onClose}>Cancel</Button>
            <Button type="button" variant="primary" disabled={!pin || busy} onClick={async () => {
              if (!pin) return;
              setBusy(true); setMsg("Getting the address of the pin…");
              const a = await addressAt(pin.lat, pin.lng).catch(() => null);
              setBusy(false);
              onPick(pin, a);
            }}>Use this location</Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
