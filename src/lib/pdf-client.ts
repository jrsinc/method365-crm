"use client";
/**
 * PDFs made in the browser as pictures of the page: they look exactly like the document on screen, but there is
 * no text layer, so nothing can be selected or copied out of them.
 */
import { toCanvas } from "html-to-image";
import { jsPDF } from "jspdf";

const A4 = { w: 210, h: 297 }; // mm
const MARGIN = 10; // mm

/** Renders the element to an A4 PDF (as many pages as needed), image only. */
export async function elementToPdf(el: HTMLElement) {
  if (document.fonts?.ready) await document.fonts.ready;
  // Web fonts are left out (they come from another site and can't be read); the page's fallback font is used.
  // Elements marked data-pdf-skip (on-screen hints) are left out; data-pdf-page-break starts a new page.
  const skip = (n: HTMLElement) => !(n instanceof HTMLElement && n.dataset && "pdfSkip" in n.dataset);
  const breaksCss = [...el.querySelectorAll<HTMLElement>("[data-pdf-page-break]")].map((b) => {
    let top = 0;
    for (const s of el.querySelectorAll<HTMLElement>("[data-pdf-skip]")) if (s.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) top += s.getBoundingClientRect().height + parseFloat(getComputedStyle(s).marginTop) + parseFloat(getComputedStyle(s).marginBottom);
    return b.getBoundingClientRect().top - el.getBoundingClientRect().top - top;
  });
  const canvas = await toCanvas(el, { pixelRatio: 2, backgroundColor: "#ffffff", skipFonts: true, filter: skip as (n: HTMLElement) => boolean });
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const contentW = A4.w - MARGIN * 2, contentH = A4.h - MARGIN * 2;
  const pxPerMm = canvas.width / contentW;
  const pagePx = Math.floor(contentH * pxPerMm);
  // Prefer to break pages on a blank row so text lines aren't cut in half.
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const blankRow = (y: number) => {
    const row = ctx.getImageData(0, y, canvas.width, 1).data;
    for (let i = 0; i < row.length; i += 16) if (row[i] < 245 || row[i + 1] < 245 || row[i + 2] < 245) return false;
    return true;
  };
  const scale = canvas.width / el.getBoundingClientRect().width;
  const breaks = breaksCss.map((t) => Math.round(t * scale)).filter((b) => b > 0 && b < canvas.height).sort((a, b) => a - b);
  let y = 0, page = 0;
  while (y < canvas.height) {
    let h = Math.min(pagePx, canvas.height - y);
    const forced = breaks.find((b) => b > y && b <= y + h);
    if (forced !== undefined) h = forced - y;
    else if (y + h < canvas.height) {
      for (let back = 0; back < pagePx * 0.25; back += 2) if (blankRow(y + h - back)) { h -= back; break; }
    }
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = h;
    slice.getContext("2d")!.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    if (page > 0) pdf.addPage();
    pdf.addImage(slice.toDataURL("image/jpeg", 0.9), "JPEG", MARGIN, MARGIN, contentW, h / pxPerMm);
    y += h;
    page++;
  }
  return pdf;
}

/** The PDF as base64 (no data: prefix), e.g. to attach to an email. */
export async function elementToPdfBase64(el: HTMLElement) {
  const pdf = await elementToPdf(el);
  return pdf.output("datauristring").split(",")[1] ?? "";
}

/**
 * Renders a wide element (e.g. the Organogram chart) onto a single landscape page with a title, shrinking it to
 * fit. The page grows past A4 only when shrinking would make the text too small to read.
 */
/** Letterhead for a one-page export: logo on the left, title in the middle, company name and address on the right. */
export type PdfLetterhead = {
  /** Company logo as a data: URL (PNG or JPEG), if there is one. */
  logo?: string | null;
  companyName?: string;
  companyAddress?: string;
  /** Big title in the middle, e.g. "Organogram". */
  center: string;
  /** Smaller line under the title, e.g. the department shown. */
  subtitle?: string;
  /** Footer text on the left, e.g. "Exported 8 Dec 2026, 4:56 PM by Pratik Shah". */
  footer: string;
};

/** Loads an image URL as a data: URL with its size (for jsPDF). Null if it can't be loaded. */
export async function imageForPdf(url: string): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const blob = await res.blob();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = bmp.width; c.height = bmp.height;
    c.getContext("2d")!.drawImage(bmp, 0, 0);
    return { data: c.toDataURL("image/png"), w: bmp.width, h: bmp.height };
  } catch {
    return null;
  }
}

/**
 * One page with the element as a picture. With a letterhead: logo left, title centre, company right, a rule below,
 * and a footer line (e.g. the export time) at the bottom. Without one: a plain title line, as before.
 */
export async function elementToSinglePagePdf(el: HTMLElement, title: string, letterhead?: PdfLetterhead) {
  if (document.fonts?.ready) await document.fonts.ready;
  const canvas = await toCanvas(el, {
    pixelRatio: 2, backgroundColor: "#ffffff", skipFonts: true,
    width: el.scrollWidth, height: el.scrollHeight, style: { margin: "0" },
  });
  const logo = letterhead?.logo ? await imageForPdf(letterhead.logo) : null;
  const pxToMm = 25.4 / 96 / 2; // pixelRatio 2, 96 px per inch
  const imgW = canvas.width * pxToMm, imgH = canvas.height * pxToMm;
  const head = letterhead ? 26 : 14; // mm above the picture
  const foot = letterhead ? 10 : 0; // mm below it
  // Never shrink below 45% (text stays readable); grow the page instead.
  const minScale = 0.45;
  let pageW = 297, pageH = 210;
  const scale = Math.min(1, (pageW - MARGIN * 2) / imgW, (pageH - MARGIN * 2 - head - foot) / imgH);
  const s = Math.max(scale, minScale);
  if (s > scale) { pageW = Math.max(pageW, imgW * s + MARGIN * 2); pageH = Math.max(pageH, imgH * s + MARGIN * 2 + head + foot); }
  const pdf = new jsPDF({ unit: "mm", format: [pageW, pageH], orientation: pageW >= pageH ? "landscape" : "portrait", compress: true });
  if (!letterhead) {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.text(title, MARGIN, MARGIN + 5);
  } else {
    const top = MARGIN, band = 18; // header band height in mm
    const third = (pageW - MARGIN * 2) / 3;
    // Left: the logo, fitted into the left third of the band.
    if (logo) {
      const maxW = Math.min(third - 4, 60), maxH = band;
      const k = Math.min(maxW / logo.w, maxH / logo.h);
      pdf.addImage(logo.data, "PNG", MARGIN, top + (band - logo.h * k) / 2, logo.w * k, logo.h * k);
    } else if (letterhead.companyName) {
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(13); pdf.setTextColor(30, 41, 59);
      pdf.text(pdf.splitTextToSize(letterhead.companyName, third - 4).slice(0, 2), MARGIN, top + 8);
    }
    // Middle: the title.
    pdf.setTextColor(15, 23, 42);
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(20);
    pdf.text(letterhead.center, pageW / 2, top + (letterhead.subtitle ? 8 : 11), { align: "center" });
    if (letterhead.subtitle) {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(10); pdf.setTextColor(71, 85, 105);
      pdf.text(letterhead.subtitle, pageW / 2, top + 14, { align: "center" });
    }
    // Right: company name and address.
    const right = pageW - MARGIN;
    let y = top + 4;
    if (letterhead.companyName) {
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(11); pdf.setTextColor(15, 23, 42);
      for (const line of pdf.splitTextToSize(letterhead.companyName, third - 4).slice(0, 2)) { pdf.text(line, right, y, { align: "right" }); y += 4.6; }
    }
    if (letterhead.companyAddress) {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); pdf.setTextColor(71, 85, 105);
      const lines = letterhead.companyAddress.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
        .flatMap((l) => pdf.splitTextToSize(l, third - 4) as string[]).slice(0, Math.max(1, Math.floor((top + band + 2 - y) / 3.6)));
      for (const line of lines) { pdf.text(line, right, y, { align: "right" }); y += 3.6; }
    }
    // Rule under the header.
    pdf.setDrawColor(203, 213, 225); pdf.setLineWidth(0.3);
    pdf.line(MARGIN, top + band + 3, pageW - MARGIN, top + band + 3);
    // Footer: rule, export time on the left, page on the right.
    const fy = pageH - MARGIN + 2;
    pdf.line(MARGIN, fy - 5, pageW - MARGIN, fy - 5);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); pdf.setTextColor(71, 85, 105);
    pdf.text(letterhead.footer, MARGIN, fy);
    pdf.text("Page 1 of 1", pageW - MARGIN, fy, { align: "right" });
    pdf.setTextColor(0, 0, 0);
  }
  const w = imgW * s, h = imgH * s;
  pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", Math.max(MARGIN, (pageW - w) / 2), MARGIN + head, w, h);
  return pdf;
}
