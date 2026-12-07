"use client";
import { useState } from "react";
import { elementToSinglePagePdf } from "@/lib/pdf-client";
import { Button } from "@/components/ui";

/** Super Admins: save the Organogram chart (as currently filtered) as a one-page PDF. */
export function OrgPdfButton({ title, fileName }: { title: string; fileName: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const save = async () => {
    const el = document.getElementById("org-chart");
    if (!el) return;
    setBusy(true); setErr("");
    // Darker connector lines while the picture is taken, so they survive being shrunk onto the page.
    const wrap = el.closest(".org");
    wrap?.classList.add("org-export");
    try { (await elementToSinglePagePdf(el, title)).save(fileName); } catch (e) { setErr((e as Error).message || "Couldn't make the PDF."); }
    wrap?.classList.remove("org-export");
    setBusy(false);
  };
  return (
    <>
      {err && <span className="text-sm text-red-700">{err}</span>}
      <Button type="button" onClick={save} disabled={busy}>{busy ? "Making PDF…" : "Export PDF"}</Button>
    </>
  );
}
