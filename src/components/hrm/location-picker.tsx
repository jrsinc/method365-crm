"use client";
import { useState } from "react";
import { Button } from "../ui";
import { getFix } from "./tracker";

/** Work location form: fills Latitude and Longitude from this device's GPS. */
export function LocationPicker() {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (id: string, v: string) => {
    const el = document.getElementById(id) as HTMLInputElement | null;
    if (!el) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, v);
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
          setMsg(`Filled in from this device (accurate to about ${f.accuracy} m).${f.accuracy > 50 ? " Try again outside for a closer fix." : ""}`);
        } catch (e) {
          setMsg(e instanceof Error ? e.message : "Location unavailable.");
        } finally { setBusy(false); }
      }}>Use my current location</Button>
      <span className="text-xs text-ink-2" role="status">{msg ?? "Stand at the work location and press the button, or type the coordinates."}</span>
    </div>
  );
}
