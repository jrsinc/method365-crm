import "server-only";
import { all } from "./db";
import { getBranding } from "./branding";

/**
 * Keeps the two sides apart: customers never see supplier details (on quotes and sales orders), and suppliers
 * never see customer details (on purchase orders). These checks spot a customer's or supplier's name, address,
 * email or phone number in free text such as "Deliver to" or "Ship from".
 */

/** Our own name when Company branding has none set: purchase orders deliver to us. */
export const DEFAULT_COMPANY_NAME = "Jupiter Research Services";

/** "Deliver to" for purchase orders: our company name and address (Company branding). */
export function companyDeliverTo() {
  const b = getBranding();
  return [b.company_name.trim() || DEFAULT_COMPANY_NAME, b.company_address.trim()].filter(Boolean).join("\n");
}

const norm = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9@.]+/g, " ").replace(/\s+/g, " ").trim()} `;
const digits = (s: string) => s.replace(/\D/g, "");
/** The telling lines of an address: street and unit lines (they have a number), not a bare city or country. */
const addrLines = (s: string | null | undefined) =>
  (s ?? "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length >= 6 && /\d/.test(l) && /[a-z]/i.test(l));

type Marker = { label: string; text: string };

function found(text: string | null | undefined, markers: Marker[], phones: Marker[] = []): string | null {
  if (!text || !text.trim()) return null;
  const t = norm(text), d = digits(text);
  const own = norm(`${getBranding().company_name} ${DEFAULT_COMPANY_NAME} ${getBranding().company_address}`);
  for (const m of markers) {
    const k = norm(m.text);
    // Short or generic words would match by accident; our own name and address never count.
    if (k.trim().length < 5 || own.includes(k)) continue;
    if (t.includes(k)) return m.label;
  }
  for (const p of phones) {
    const k = digits(p.text);
    if (k.length >= 7 && d.includes(k)) return p.label;
  }
  return null;
}

/** Names the customer detail found in the text (e.g. "the customer's name, Acme Pharma"), or null. */
export function customerDetailIn(text: string | null | undefined, salesOrderId?: string | null): string | null {
  if (!text || !text.trim()) return null;
  const markers: Marker[] = [];
  for (const a of all<{ name: string; address: string | null; billing_address: string | null; shipping_address: string | null; phone: string | null }>(
    "SELECT name, address, billing_address, shipping_address, phone FROM accounts")) {
    markers.push({ label: `the customer's name (${a.name})`, text: a.name });
    for (const addr of [a.address, a.billing_address, a.shipping_address]) for (const l of addrLines(addr)) markers.push({ label: `${a.name}'s address`, text: l });
  }
  for (const c of all<{ email: string | null }>("SELECT email FROM contacts WHERE email IS NOT NULL AND email <> ''")) markers.push({ label: "a customer contact's email", text: c.email! });
  if (salesOrderId) {
    for (const so of all<{ ship_to: string | null; bill_to: string | null }>("SELECT ship_to, bill_to FROM sales_orders WHERE id = ?", salesOrderId)) {
      for (const l of addrLines(so.ship_to)) markers.push({ label: "the customer's ship-to address", text: l });
      for (const l of addrLines(so.bill_to)) markers.push({ label: "the customer's bill-to address", text: l });
    }
  }
  const phones = all<{ name: string; phone: string | null }>("SELECT name, phone FROM accounts WHERE phone IS NOT NULL AND phone <> ''")
    .map((a) => ({ label: `${a.name}'s phone number`, text: a.phone! }));
  return found(text, markers, phones);
}

/** Names the supplier detail found in the text (e.g. "the supplier's name, Global Pharma"), or null. */
export function supplierDetailIn(text: string | null | undefined): string | null {
  if (!text || !text.trim()) return null;
  const rows = all<{ name: string; email: string | null; phone: string | null; contact_name: string | null }>("SELECT name, email, phone, contact_name FROM suppliers");
  const markers: Marker[] = rows.flatMap((s) => [
    { label: `the supplier's name (${s.name})`, text: s.name },
    ...(s.email ? [{ label: `${s.name}'s email`, text: s.email }] : []),
    ...(s.contact_name && s.contact_name.trim().includes(" ") ? [{ label: `${s.name}'s contact person`, text: s.contact_name }] : []),
  ]);
  const phones = rows.filter((s) => s.phone).map((s) => ({ label: `${s.name}'s phone number`, text: s.phone! }));
  return found(text, markers, phones);
}
