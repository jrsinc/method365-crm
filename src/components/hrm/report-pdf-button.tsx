"use client";
import { useState } from "react";
import { elementToSinglePagePdf } from "@/lib/pdf-client";
import { Button } from "../ui";

/** Saves the report shown on the page (element by id) as a PDF, always in light colours. */
export function ReportPdfButton({ elementId, title, fileName }: { elementId: string; title: string; fileName: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const save = async () => {
    const el = document.getElementById(elementId);
    if (!el) return;
    setBusy(true); setErr("");
    const root = document.documentElement;
    const theme = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "light");
    try { (await elementToSinglePagePdf(el, title)).save(fileName); } catch (e) { setErr((e as Error).message || "Couldn't make the PDF."); }
    if (theme == null) root.removeAttribute("data-theme"); else root.setAttribute("data-theme", theme);
    setBusy(false);
  };
  return (
    <>
      {err && <span className="text-sm text-danger">{err}</span>}
      <Button type="button" size="sm" onClick={save} disabled={busy}>{busy ? "Making PDF…" : "Export PDF"}</Button>
    </>
  );
}
