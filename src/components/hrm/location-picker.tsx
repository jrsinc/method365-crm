"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../ui";
import { getFix } from "./tracker";
import { MapPicker } from "./map-picker";
import { addressAt, findPlaces } from "@/lib/actions/hrm";

const field = (id: string) => document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null;
const read = (id: string) => field(id)?.value.trim() ?? "";
const set = (id: string, v: string) => {
  const el = field(id);
  if (!el) return;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set?.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
};
const coords = () => {
  const lat = Number(read("f_latitude")), lng = Number(read("f_longitude"));
  return read("f_latitude") && read("f_longitude") && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
};

/**
 * Work location form helpers:
 * - typing the address fills Latitude and Longitude by itself (looked up on OpenStreetMap);
 * - "Find on map" opens a map to search the address and put the pin exactly;
 * - "Use my current location" takes this device's GPS.
 */
export function LocationPicker() {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [map, setMap] = useState<{ start: { lat: number; lng: number } | null; radius: number; address: string; fromGps?: boolean } | null>(null);
  const lastLooked = useRef("");

  /** Address → coordinates, used when the address field is left and the coordinates are empty or came from an older address. */
  const fromAddress = useCallback(async (force = false) => {
    const a = read("f_address");
    if (a.length < 5 || (!force && a === lastLooked.current)) return;
    lastLooked.current = a;
    setBusy(true); setMsg("Finding this address on the map…");
    const r = await findPlaces(a).catch(() => ({ places: [], error: "The map service didn't answer." }));
    setBusy(false);
    const p = r.places[0];
    if (!p) { setMsg(`${r.error ?? "Address not found."} Use "Find on map" to put the pin yourself.`); return; }
    set("f_latitude", p.lat.toFixed(6));
    set("f_longitude", p.lng.toFixed(6));
    setMsg(`Latitude and longitude filled in from the address (${p.label}). Check the pin with "Find on map" for the exact spot.`);
  }, []);

  useEffect(() => {
    const el = field("f_address");
    if (!el) return;
    // Editing a saved location: only look up again once the address is changed.
    if (coords()) lastLooked.current = el.value.trim();
    const onBlur = () => void fromAddress();
    el.addEventListener("blur", onBlur);
    return () => el.removeEventListener("blur", onBlur);
  }, [fromAddress]);

  return (
    <div className="mb-4 rounded-md border border-line bg-surface-2 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="primary" disabled={busy} onClick={() => {
          setMap({ start: coords(), radius: Number(read("f_radius_m")) || 200, address: read("f_address") });
        }}>Find on map</Button>
        <Button type="button" size="sm" disabled={busy} onClick={() => void fromAddress(true)}>Get coordinates from address</Button>
        <Button type="button" size="sm" disabled={busy} onClick={async () => {
          setBusy(true); setMsg("Finding your location…");
          try {
            const f = await getFix();
            set("f_latitude", f.lat.toFixed(6));
            set("f_longitude", f.lng.toFixed(6));
            const near = `This device's location is accurate to about ${f.accuracy} m`;
            setMsg(`${near}. Looking up the address…`);
            const address = await addressAt(f.lat, f.lng).catch(() => null);
            if (address) { set("f_address", address); lastLooked.current = address; }
            setMsg(`${near}, so the pin and street address are a best guess. Drag the pin onto the exact building, and add the unit or floor number to the address yourself (maps don't know unit numbers).`);
            // Open the map on that spot so the pin can be put on the exact building.
            setMap({ start: { lat: f.lat, lng: f.lng }, radius: Number(read("f_radius_m")) || 200, address: read("f_address"), fromGps: true });
          } catch (e) {
            setMsg(e instanceof Error ? e.message : "Location unavailable.");
          } finally { setBusy(false); }
        }}>Use my current location</Button>
      </div>
      <p className="mt-1.5 text-xs text-ink-2" role="status">{msg ?? "Type the address and the latitude and longitude fill in by themselves. Use \"Find on map\" to put the pin on the exact spot."}</p>
      <MapPicker open={!!map} start={map?.start ?? null} radius={map?.radius ?? 200} address={map?.address ?? ""} onClose={() => setMap(null)}
        onPick={(p, address) => {
          set("f_latitude", p.lat.toFixed(6));
          set("f_longitude", p.lng.toFixed(6));
          // A GPS address was only a guess: replace it with the address at the pin that was put in place.
          const typed = map?.fromGps ? "" : read("f_address");
          if (!typed && address) set("f_address", address);
          lastLooked.current = read("f_address");
          setMap(null);
          setMsg(`Pin saved: ${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}.${!typed && address ? " Address filled in from the map: check it and add the unit or floor number." : ""}`);
        }} />
    </div>
  );
}
