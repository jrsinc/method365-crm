"use client";
import { useState } from "react";
import { elementToSinglePagePdf } from "@/lib/pdf-client";
import { Button } from "@/components/ui";

/**
 * Super Admins: save the Organogram chart (as currently filtered) as a one-page PDF with a letterhead
 * (company logo left, "Organogram" in the middle, company name and address right) and the export time in the footer.
 */
export function OrgPdfButton({ title, subtitle, fileName, company, by }: {
  title: string; subtitle?: string; fileName: string;
  company: { name: string; address: string; hasLogo: boolean }; by: string;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const save = async () => {
    const el = document.getElementById("org-chart");
    if (!el) return;
    setBusy(true); setErr("");
    // Darker connector lines while the picture is taken, so they survive being shrunk onto the page.
    const wrap = el.closest(".org");
    wrap?.classList.add("org-export");
    const stamp = new Date().toLocaleString("en-US", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
    try {
      const pdf = await elementToSinglePagePdf(el, title, {
        logo: company.hasLogo ? "/api/branding/logo" : null,
        companyName: company.name, companyAddress: company.address,
        center: "Organogram", subtitle, footer: `Exported ${stamp} by ${by}`,
      });
      pdf.save(fileName);
    } catch (e) { setErr((e as Error).message || "Couldn't make the PDF."); }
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
