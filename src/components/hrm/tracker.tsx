"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { newNotices, ping, type PingResult } from "@/lib/actions/hrm";
import { HRM } from "@/lib/hrm-config";
import { Button } from "../ui";

export type TrackingEvent = Partial<PingResult> & { at: number; error?: string };
export const TRACKING_EVENT = "m365-tracking";

/**
 * Current position (fresh, high accuracy). The first reading is often rough (on computers it can be a guess from the
 * internet connection, tens of km off), so it keeps listening for up to 12 seconds and returns the most accurate
 * reading, or stops early once one is within 50 m.
 */
export function getFix(): Promise<{ lat: number; lng: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) { reject(new Error("This browser can't share its location.")); return; }
    let best: { lat: number; lng: number; accuracy: number } | null = null;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      navigator.geolocation.clearWatch(id);
      clearTimeout(timer);
      if (best) resolve(best);
      else reject(new Error("Your location isn't available right now. Try again outside or near a window."));
    };
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const f = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) };
        if (!best || f.accuracy < best.accuracy) best = f;
        if (f.accuracy <= 50) finish();
      },
      (e) => {
        if (e.code === 1) { done = true; navigator.geolocation.clearWatch(id); clearTimeout(timer); reject(new Error("Location access is blocked. Allow location for this site and try again.")); }
        else if (best) finish();
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    const timer = setTimeout(finish, 12000);
  });
}

/**
 * On every page while checked in: sends the location once a minute (the server alerts the manager if the
 * person leaves the work location), and tells the HRM home card what happened.
 */
export function HrmTracker({ active }: { active: boolean }) {
  useEffect(() => {
    if (!active) return;
    let stop = false;
    const emit = (detail: TrackingEvent) => window.dispatchEvent(new CustomEvent(TRACKING_EVENT, { detail }));
    const send = async () => {
      try {
        const fix = await getFix();
        if (stop) return;
        emit({ ...(await ping(fix)), at: Date.now() });
      } catch (e) {
        if (!stop) emit({ error: e instanceof Error ? e.message : "Location unavailable", at: Date.now() });
      }
    };
    void send();
    const t = setInterval(send, HRM.pingSeconds * 1000);
    return () => { stop = true; clearInterval(t); };
  }, [active]);
  return null;
}

/** Every 20 seconds: new notifications become browser notifications (when allowed) and update the bell. */
export function BrowserNotify({ lastId }: { lastId: number }) {
  const router = useRouter();
  const last = useRef(lastId);
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.hidden && !("Notification" in window && Notification.permission === "granted")) return;
      try {
        const list = await newNotices(last.current);
        if (!list.length) return;
        last.current = list[list.length - 1].id;
        if ("Notification" in window && Notification.permission === "granted") {
          for (const n of list) {
            const note = new Notification("method365", { body: n.title, tag: `m365-${n.id}` });
            note.onclick = () => { window.focus(); if (n.href) router.push(n.href); note.close(); };
          }
        }
        router.refresh();
      } catch { /* offline: try again next time */ }
    }, 20_000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}

/** Asks the browser for permission to show alerts (needs a click). */
export function BrowserAlertsButton() {
  const [state, setState] = useState<NotificationPermission | "unsupported" | null>(null);
  useEffect(() => {
    const read = () => setState("Notification" in window ? Notification.permission : "unsupported");
    const t = setTimeout(read, 0);
    return () => clearTimeout(t);
  }, []);
  if (state !== "default") return null;
  return (
    <Button type="button" size="sm" onClick={async () => setState(await Notification.requestPermission())}>
      Turn on browser alerts
    </Button>
  );
}
