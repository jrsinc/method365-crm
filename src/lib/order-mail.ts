import "server-only";
import { orderLines } from "./orders";
import { getBranding, nameStyle } from "./branding";
import { baseCurrency } from "./settings";
import { materialLabel } from "./goods";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A purchase order's lines as an email table (inline styles, as Outlook needs). Same columns as the PO PDF. */
export function purchaseOrderEmailTable(po: Record<string, unknown>) {
  const cur = (po.currency as string) || baseCurrency().code;
  const lines = orderLines("purchase-orders", String(po.id));
  const c = nameStyle(getBranding()).color;
  const accent = c !== "#18181a" ? c : "#14275e";
  const font = "font-family:Calibri,Arial,sans-serif;font-size:10.5pt";
  const cell = `border:1px solid #9a9a9a;padding:3px 6px;${font}`;
  const th = `${cell};background:${accent};color:#ffffff;font-weight:bold;text-align:left;white-space:nowrap`;
  const num = `${cell};text-align:right;white-space:nowrap`;
  const money = (n: number) => esc(new Intl.NumberFormat("en-US", { style: "currency", currency: cur, currencyDisplay: "narrowSymbol" }).format(n));
  const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
  const rows = lines.map((l, i) => `<tr>
<td style="${cell};text-align:center">${i + 1}</td>
<td style="${cell}"><b>${esc(l.description)}</b>${l.manufacturer ? `<br><span style="color:#555555;font-size:9pt">MFG: ${esc(l.manufacturer)}</span>` : ""}</td>
<td style="${cell};white-space:nowrap">${esc(materialLabel(l) || "—")}</td>
<td style="${cell}">${esc(l.pack_size || "—")}</td>
<td style="${num}">${qty(l.quantity)}</td>
<td style="${num}">${l.unit_price ? money(l.unit_price) : "To confirm"}</td>
<td style="${num}">${l.unit_price ? money(l.amount) : "—"}</td></tr>`).join("");
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const ship = Number(po.shipping_cost) || 0;
  const foot = (label: string, v: string, bold = false) =>
    `<tr><td colspan="6" style="${cell};text-align:right${bold ? ";font-weight:bold" : ""}">${esc(label)}</td><td style="${num}${bold ? ";font-weight:bold" : ""}">${v}</td></tr>`;
  return `<table style="border-collapse:collapse;${font}">
<tr>${["#", "Product", "NDC / DIN", "Pack size", "Qty (packs)", `Unit price (${cur})`, "Amount"].map((h) => `<th style="${th}">${esc(h)}</th>`).join("")}</tr>
${rows}
${ship ? foot("Shipping", money(ship)) : ""}${foot(`Total / ${cur}`, money(subtotal + ship), true)}
</table>`;
}
