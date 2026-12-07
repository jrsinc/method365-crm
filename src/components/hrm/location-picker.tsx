"use client";
import { useState } from "react";
import { Button } from "../ui";
import { getFix } from "./tracker";
import { addressAt } from "@/lib/actions/hrm";

/** Work location form: fills Latitude, Longitude and Address from this device's GPS. */
export function LocationPicker() {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (id: string, v: string) => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null;
    if (!el) return;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set?.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-line bg-surface-2 px-3 py-2">
      <Button type="button" size="sm" disabled={busy} onClick={async () => {
        setBusy(true); setMsg("Finding your location…");
        try {
          const f = await getFix();
          set("f_latitude", f.lat.toFixed(6));
          set("f_longitude", f.lng.toFixed(6));
          const near = `accurate to about ${f.accuracy} m${f.accuracy > 50 ? "; try again outside for a closer fix" : ""}`;
          setMsg(`Coordinates filled in (${near}). Looking up the address…`);
          const address = await addressAt(f.lat, f.lng).catch(() => null);
          if (address) set("f_address", address);
          setMsg(address
            ? `Coordinates and address filled in (${near}). Check the address and correct it if needed.`
            : `Coordinates filled in (${near}). The address couldn't be found: please type it.`);
        } catch (e) {
          setMsg(e instanceof Error ? e.message : "Location unavailable.");
        } finally { setBusy(false); }
      }}>Use my current location</Button>
      <span className="text-xs text-ink-2" role="status">{msg ?? "Stand at the work location and press the button to fill in the coordinates and address, or type them."}</span>
    </div>
  );
}
