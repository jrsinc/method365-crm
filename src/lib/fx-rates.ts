import "server-only";
import { all, get, now, run, tx } from "./db";

/**
 * Market exchange rates. Every currency's rate (units per 1 base) is refreshed from a free daily feed
 * (open.er-api.com, ExchangeRate-API's open data) when automatic updates are on, at most every 6 hours.
 */
const FEED = "https://open.er-api.com/v6/latest/";
const EVERY_MS = 6 * 60 * 60 * 1000;
const g = globalThis as unknown as { __fxTimer?: NodeJS.Timeout; __fxRunning?: boolean };

const setting = (k: string) => get<{ value: string }>("SELECT value FROM settings WHERE key = ?", `fx.${k}`)?.value ?? null;
const put = (k: string, v: string | null) => v === null
  ? run("DELETE FROM settings WHERE key = ?", `fx.${k}`)
  : run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", `fx.${k}`, v);

export type FxStatus = { auto: boolean; updatedAt: string | null; marketTime: string | null; error: string | null; missing: string[] };

export function fxStatus(): FxStatus {
  return {
    auto: setting("auto") !== "0",
    updatedAt: setting("updated_at"),
    marketTime: setting("market_time"),
    error: setting("error"),
    missing: (setting("missing") ?? "").split(",").filter(Boolean),
  };
}

export const setFxAuto = (on: boolean) => put("auto", on ? "1" : "0");

/** Fetches today's rates and updates every currency except the base. Returns how many changed, or an error. */
export async function refreshRates(): Promise<{ updated: number; missing: string[]; error?: string }> {
  if (g.__fxRunning) return { updated: 0, missing: [], error: "An update is already running." };
  g.__fxRunning = true;
  try {
    const base = get<{ code: string }>("SELECT code FROM currencies WHERE is_base = 1")?.code ?? "USD";
    let data: { result?: string; rates?: Record<string, number>; time_last_update_utc?: string };
    try {
      const res = await fetch(FEED + encodeURIComponent(base), { signal: AbortSignal.timeout(10_000), headers: { Accept: "application/json" }, cache: "no-store" });
      if (!res.ok) throw new Error(`the rate service answered ${res.status}`);
      data = await res.json();
    } catch (e) {
      const error = `Couldn't reach the rate service: ${e instanceof Error ? e.message : String(e)}`;
      put("error", error);
      return { updated: 0, missing: [], error };
    }
    const rates = data.result === "success" ? data.rates : undefined;
    if (!rates) { put("error", "The rate service sent no rates."); return { updated: 0, missing: [], error: "The rate service sent no rates." }; }
    const codes = all<{ code: string }>("SELECT code FROM currencies WHERE is_base = 0").map((r) => r.code);
    const missing: string[] = [];
    let updated = 0;
    tx(() => {
      for (const c of codes) {
        const r = rates[c];
        if (!(typeof r === "number" && r > 0)) { missing.push(c); continue; }
        updated += Number(run("UPDATE currencies SET rate = ? WHERE code = ? AND is_base = 0 AND rate <> ?", Number(r.toPrecision(8)), c, Number(r.toPrecision(8))).changes);
      }
      put("updated_at", now());
      const mt = data.time_last_update_utc ? new Date(data.time_last_update_utc) : null;
      put("market_time", mt && !Number.isNaN(mt.getTime()) ? mt.toISOString().slice(0, 19).replace("T", " ") : null);
      put("missing", missing.join(","));
      put("error", null);
    });
    return { updated, missing };
  } finally {
    g.__fxRunning = false;
  }
}

/** Once per server process: check now and every hour; refresh when automatic updates are on and the rates are 6+ hours old. */
export function startFxJobs() {
  if (g.__fxTimer) return;
  const tick = () => {
    const s = fxStatus();
    if (!s.auto) return;
    if (s.updatedAt && Date.now() - Date.parse(s.updatedAt.replace(" ", "T") + "Z") < EVERY_MS) return;
    void refreshRates().catch((e) => console.error("[fx]", e));
  };
  g.__fxTimer = setInterval(tick, 60 * 60 * 1000);
  g.__fxTimer.unref?.();
  setTimeout(tick, 30_000).unref?.();
}
