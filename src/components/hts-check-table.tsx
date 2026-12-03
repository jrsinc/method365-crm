"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { htsCheckProducts, setHtsCodes } from "@/lib/actions/hts-check";
import type { HtsProductCheck } from "@/lib/hts";
import { askPassword } from "./password-prompt";
import { Button, Card, Notice } from "./ui";
import Link from "./link";

export type HtsCheckRow = { id: string; number: string | null; name: string; material_id_type: string | null; material_id: string | null; hts_code: string | null; status: string | null };

const BADGE: Record<HtsProductCheck["status"], { label: string; cls: string }> = {
  match: { label: "✓ Match", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" },
  exists: { label: "✓ Valid code", cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/25 dark:text-emerald-300" },
  differs: { label: "⚠ Not a match", cls: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
  missing: { label: "Missing", cls: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
  notfound: { label: "✗ Not found", cls: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300" },
  invalid: { label: "✗ Not a valid code", cls: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300" },
  error: { label: "Not checked", cls: "bg-surface-2 text-ink-2" },
};
const ATTENTION = new Set(["differs", "missing", "notfound", "invalid"]);
const BATCH = 10;

/** The products with their HTS check results. Checks run in batches when the page opens; fixes ask for the password. */
export function HtsCheckTable({ rows: initial, editable }: { rows: HtsCheckRow[]; editable: boolean }) {
  const [rows, setRows] = useState(initial);
  const [res, setRes] = useState<Record<string, HtsProductCheck>>({});
  const [done, setDone] = useState(0);
  const [filter, setFilter] = useState<"attention" | "all" | "ok">("attention");
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [saving, startSave] = useTransition();
  const started = useRef(false);

  const runChecks = async (ids: string[]) => {
    for (let i = 0; i < ids.length; i += BATCH) {
      const part = await htsCheckProducts(ids.slice(i, i + BATCH));
      setRes((r) => ({ ...r, ...part }));
      setDone((d) => d + Math.min(BATCH, ids.length - i));
    }
  };
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void runChecks(initial.map((r) => r.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checking = done < initial.length;
  const fixes = rows.filter((r) => res[r.id]?.fix);
  const count = (pred: (s: HtsProductCheck["status"]) => boolean) => rows.filter((r) => res[r.id] && pred(res[r.id].status)).length;
  const shown = rows.filter((r) => {
    const s = res[r.id]?.status;
    if (filter === "all") return true;
    if (!s) return false;
    return filter === "attention" ? ATTENTION.has(s) : s === "match" || s === "exists";
  });

  const apply = async (list: { id: string; code: string }[]) => {
    if (!list.length) return;
    const pw = await askPassword(list.length === 1 ? "Enter your password to change this product's HTS code." : `Enter your password to change the HTS code of ${list.length} products.`);
    if (!pw) return;
    startSave(async () => {
      const r = await setHtsCodes(list, pw);
      if (!r.ok) { setMsg({ tone: "red", text: r.error ?? "Nothing was changed." }); return; }
      const saved = new Map(list.filter((c) => r.saved.includes(c.id)).map((c) => [c.id, c.code]));
      setRows((xs) => xs.map((x) => (saved.has(x.id) ? { ...x, hts_code: saved.get(x.id)! } : x)));
      const text = `HTS code saved for ${saved.size} product${saved.size === 1 ? "" : "s"}.`;
      setMsg({ tone: "green", text: `${text} Checking again…` });
      await runChecks([...saved.keys()]);
      setDone(initial.length);
      setMsg({ tone: "green", text: `${text} Checked again with hts.usitc.gov.` });
    });
  };

  return (
    <div className="space-y-3">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-md border border-line bg-surface p-0.5 text-xs font-medium" role="radiogroup" aria-label="Show">
          {([["attention", `Needs attention (${count((s) => ATTENTION.has(s))})`], ["ok", `OK (${count((s) => s === "match" || s === "exists")})`], ["all", `All (${rows.length})`]] as const).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={filter === v} onClick={() => setFilter(v)}
              className={`rounded px-2.5 py-1 ${filter === v ? "bg-accent text-accent-ink" : "text-ink-2 hover:text-ink"}`}>{l}</button>
          ))}
        </div>
        {checking
          ? <span className="text-sm text-ink-2" role="status">Checking with hts.usitc.gov… {done} of {initial.length}</span>
          : <span className="text-sm text-ink-2">All {initial.length} checked.</span>}
        {editable && fixes.length > 0 && (
          <Button type="button" variant="primary" disabled={saving} className="ml-auto"
            onClick={() => apply(fixes.map((r) => ({ id: r.id, code: res[r.id].fix!.code })))}>
            {saving ? "Saving…" : `Apply all ${fixes.length} suggestion${fixes.length === 1 ? "" : "s"}`}
          </Button>
        )}
      </div>
      {checking && <div className="h-1.5 overflow-hidden rounded bg-surface-2"><div className="h-full bg-accent transition-all" style={{ width: `${Math.round((done / Math.max(1, initial.length)) * 100)}%` }} /></div>}
      <Card pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-2">
                <th className="px-3 py-2 font-medium">Product</th>
                <th className="w-36 px-3 py-2 font-medium">HTS code</th>
                <th className="w-32 px-3 py-2 font-medium">Result</th>
                <th className="px-3 py-2 font-medium">Details</th>
                {editable && <th className="w-44 px-3 py-2 font-medium">Suggested</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const c = res[r.id];
                return (
                  <tr key={r.id} className="border-b border-line align-top">
                    <td className="px-3 py-2">
                      <Link href={`/catalogue/${r.id}`} className="font-medium text-accent hover:underline">{r.name}</Link>
                      <p className="text-xs text-ink-3">{[r.number, r.material_id && `${r.material_id_type ?? "NDC"} ${r.material_id}`, r.status !== "Active" && r.status].filter(Boolean).join(" · ")}</p>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{r.hts_code || <span className="text-ink-3">—</span>}</td>
                    <td className="px-3 py-2">{c ? <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${BADGE[c.status].cls}`}>{BADGE[c.status].label}</span> : <span className="text-xs text-ink-3">Checking…</span>}</td>
                    <td className="px-3 py-2 text-xs text-ink-2">{c?.message}</td>
                    {editable && (
                      <td className="px-3 py-2">
                        {c?.fix && (
                          <div className="space-y-1">
                            <p className="tabular-nums font-medium">{c.fix.code}</p>
                            <Button type="button" size="sm" disabled={saving} onClick={() => apply([{ id: r.id, code: c.fix!.code }])}>Use</Button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {shown.length === 0 && (
                <tr><td colSpan={editable ? 5 : 4} className="px-3 py-6 text-center text-ink-2">
                  {checking && filter !== "all" ? "Results appear here as products are checked." : filter === "attention" ? "Nothing needs attention." : "No products."}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-ink-3">
        Source: US Harmonized Tariff Schedule, <a href="https://hts.usitc.gov/" target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">hts.usitc.gov</a>.
        &quot;Match&quot; means the code&apos;s line names the product&apos;s active substance or, when no line names it, is the line for its therapeutic class (ATC class from the US National Library of Medicine);
        &quot;Valid code&quot; means it exists but the substance wasn&apos;t recognised, so it can&apos;t be compared. Confirm the classification before shipping.{!editable && " Only people who manage products can change HTS codes."}
      </p>
    </div>
  );
}
