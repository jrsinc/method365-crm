import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { RESOURCES } from "@/lib/resources";
import { getRecord } from "@/lib/records";
import { get } from "@/lib/db";
import { date, money2 } from "@/lib/format";
import { getBranding, logoUrl, nameStyle } from "@/lib/branding";
import { materialLabel } from "@/lib/goods";
import { baseCurrency } from "@/lib/settings";
import { orderLines, type OrderKind } from "@/lib/orders";
import { PrintButton } from "./quotes/[id]/print-button";
import { getPolicy, parsePolicy } from "@/lib/order-policies";
import { DEFAULT_COMPANY_NAME, companyDeliverTo, customerDetailIn, supplierDetailIn } from "@/lib/privacy";

/** The printable sales order or purchase order (same look as the quote PDF), with a Download PDF button. */
export async function OrderDocument({ kind, id }: { kind: OrderKind; id: string }) {
  const user = await requireUser();
  const o = getRecord(RESOURCES[kind], user, id);
  if (!o) notFound();
  const so = kind === "sales-orders";
  const lines = orderLines(kind, id);
  const cur = (o.currency as string) || baseCurrency().code;
  const m = (n: number) => money2(n, cur);
  const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
  const brand = getBranding();
  const logo = logoUrl(brand);
  const ns = nameStyle(brand);
  const accent = ns.color !== "#18181a" ? ns.color : "#14275e";
  const number = String(o.number ?? "");

  const account = so && o.account_id ? get<{ name: string }>("SELECT name FROM accounts WHERE id = ?", o.account_id as string) : null;
  const contact = so && o.contact_id ? get<{ first_name: string; last_name: string | null; email: string | null; phone: string | null }>("SELECT first_name, last_name, email, phone FROM contacts WHERE id = ?", o.contact_id as string) : null;
  const supplier = !so && o.supplier_id ? get<{ name: string; contact_name: string | null; email: string | null; phone: string | null; state: string | null; zip: string | null; city: string | null; country: string | null }>(
    "SELECT name, contact_name, email, phone, city, state, zip, country FROM suppliers WHERE id = ?", o.supplier_id as string) : null;
  const quote = so && o.quote_id ? get<{ number: string | null }>("SELECT number FROM quotes WHERE id = ?", o.quote_id as string) : null;
  // Purchase orders never show the opportunity (it belongs to the customer side).
  const opp = so && o.deal_id ? get<{ number: string | null }>("SELECT number FROM deals WHERE id = ?", o.deal_id as string) : null;
  // Suppliers never see customer details; customers never see supplier details.
  const shipTo = so ? String(o.ship_to || "—") : (String(o.ship_to ?? "").trim() && !customerDetailIn(String(o.ship_to), o.sales_order_id as string | null) ? String(o.ship_to) : companyDeliverTo());
  const shipFrom = so && o.ship_from && !supplierDetailIn(String(o.ship_from)) ? String(o.ship_from) : null;
  const poNotes = !so && o.notes && customerDetailIn(String(o.notes), o.sales_order_id as string | null) ? null : o.notes;
  const companyName = brand.company_name || (so ? "" : DEFAULT_COMPANY_NAME);
  const owner = o.owner_id ? get<{ name: string; job_title: string | null; email: string }>("SELECT name, job_title, email FROM users WHERE id = ?", o.owner_id as string) : null;

  const policy = parsePolicy(getPolicy(so ? "sales_order" : "purchase_order"));
  const policyTitle = policy.find((b) => b.type === "title");
  const policyTerms = policy.flatMap((b) => (b.type === "term" ? [b] : []));
  const policyLines = policy.flatMap((b) => (b.type === "line" || (b.type === "title" && b !== policyTitle) ? [b.text] : []));

  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const discountPct = so ? Number(o.discount_pct) || 0 : 0, taxPct = so ? Number(o.tax_pct) || 0 : 0;
  const discount = subtotal * discountPct / 100;
  const tax = (subtotal - discount) * taxPct / 100;
  const extra = so ? Number(o.handling_charge) || 0 : Number(o.shipping_cost) || 0;
  const total = subtotal - discount + tax + extra;

  return (
    <main className="mx-auto max-w-4xl bg-white p-8 text-[#18181a] print:p-0">
      <div className="no-print mb-6 flex items-center justify-end gap-3">
        <PrintButton fileName={`${so ? "SalesOrder" : "PO"}-${number.replace(/[^\w.-]+/g, "_") || id}.pdf`} />
      </div>
      <p className="hidden text-center text-sm print:block">Use the Download PDF button to save or print this document.</p>
      <div id="doc" className="select-none bg-white px-3 py-2 text-[13px] print:hidden">
        <header className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            {logo && <img src={logo} alt={`${brand.company_name || "Company"} logo`} className="mb-2 max-h-16 max-w-[240px] object-contain" />}
            {!logo && ns.show && brand.company_name && <p className="font-semibold leading-tight" style={{ fontSize: ns.size, color: ns.color }}>{brand.company_name}</p>}
          </div>
          <div className="text-right text-xs leading-5 text-[#52514e]">
            {companyName && <p className="text-sm font-semibold text-[#18181a]">{companyName}</p>}
            {brand.company_address && <p className="whitespace-pre-wrap">{brand.company_address}</p>}
            <p>{[brand.company_phone, brand.company_email, brand.company_website].filter(Boolean).join(" · ")}</p>
            {brand.company_tax_id && <p>Tax ID: {brand.company_tax_id}</p>}
          </div>
        </header>
        <div className="mt-4 h-1 rounded-full" style={{ background: accent }} />

        <div className="mt-5 flex items-end justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight">{so ? "Sales Order" : "Purchase Order"}</h1>
          <div className="text-right">
            <p className="text-lg font-semibold">{number}</p>
            <p className="text-xs text-[#7b7a74]">Date {date(o.order_date || o.created_at)}</p>
          </div>
        </div>

        <section className="mt-5 grid grid-cols-3 gap-3">
          {so ? (
            <Box title="Customer">
              {account && <p className="font-semibold uppercase">{account.name}</p>}
              {contact && <p>Attn: {contact.first_name} {contact.last_name ?? ""}</p>}
              {contact?.email && <p className="break-all text-[#52514e]">{contact.email}</p>}
              {o.bill_to ? <p className="mt-1 whitespace-pre-wrap text-[#52514e]">{String(o.bill_to)}</p> : null}
            </Box>
          ) : (
            <Box title="Supplier">
              {supplier && <p className="font-semibold uppercase">{supplier.name}</p>}
              {supplier?.contact_name && <p>Attn: {supplier.contact_name}</p>}
              {supplier?.email && <p className="break-all text-[#52514e]">{supplier.email}</p>}
              {supplier?.phone && <p className="text-[#52514e]">{supplier.phone}</p>}
              {supplier && (supplier.city || supplier.country) && <p className="mt-1 whitespace-pre-wrap text-[#52514e]">{[supplier.city, supplier.state, supplier.zip, supplier.country].filter(Boolean).join(", ")}</p>}
            </Box>
          )}
          <Box title={so ? "Order details" : "PO details"}>
            <Row k={so ? "Order date" : "PO date"} v={date(o.order_date || o.created_at)} />
            {so ? <Row k="Customer PO #" v={String(o.customer_po || "—")} strong /> : <Row k="Expected delivery" v={o.expected_date ? date(o.expected_date) : "—"} strong />}
            {quote?.number && <Row k="Our quote" v={quote.number} />}
            {opp?.number && <Row k="Opportunity" v={opp.number} />}
            <Row k="Payment terms" v={String(o.payment_terms || "—")} />
          </Box>
          <Box title="Shipping">
            <Row k="Incoterm" v={String(o.incoterm || "—")} />
            {so && o.expected_ship_date ? <Row k="Expected ship date" v={date(o.expected_ship_date)} /> : null}
            {shipFrom ? (
              <div className="mt-1">
                <p className="text-[#7b7a74]">Ship from</p>
                <p className="whitespace-pre-wrap">{shipFrom}</p>
              </div>
            ) : null}
            <div className="mt-1">
              <p className="text-[#7b7a74]">{so ? "Ship to" : "Deliver to"}</p>
              <p className="whitespace-pre-wrap">{shipTo}</p>
            </div>
          </Box>
        </section>

        <table className="mt-6 w-full border-collapse text-[12px]">
          <thead>
            <tr className="text-left text-white" style={{ background: accent }}>
              {["#", "Product", "Pack size", "Qty (packs)", so ? "Unit price" : "Unit cost", "Amount", "Lot", "Expiry"].map((h, i) => (
                <th key={h} className={`px-2 py-1.5 font-semibold ${i >= 3 && i <= 5 ? "text-right" : ""}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id} className="border-b border-[#e3e2dd] align-top">
                <td className="px-2 py-2 tabular-nums text-[#7b7a74]">{String(i + 1).padStart(2, "0")}</td>
                <td className="px-2 py-2">
                  <p className="font-semibold">{l.description}</p>
                  {l.material_id && <p className="text-[11px] text-[#52514e]">{materialLabel(l)}</p>}
                  {l.manufacturer && <p className="text-[11px] text-[#52514e]">MFG: {l.manufacturer}</p>}
                </td>
                <td className="px-2 py-2">{l.pack_size || "—"}</td>
                <td className="px-2 py-2 text-right tabular-nums">{qty(l.quantity)}</td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{l.unit_price ? m(l.unit_price) : "To confirm"}</td>
                <td className="whitespace-nowrap px-2 py-2 text-right font-semibold tabular-nums">{l.unit_price ? m(l.amount) : "—"}</td>
                <td className="px-2 py-2">{l.lot_number || "TBD"}</td>
                <td className="px-2 py-2">{l.expiry || "TBD"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {lines.length === 0 && <p className="mt-6 text-sm text-[#7b7a74]">No lines.</p>}

        <section className="mt-6 grid grid-cols-[1fr_300px] gap-4">
          <div className="rounded-xl border border-[#e3e2dd] p-4 text-xs text-[#52514e]">
            {poNotes ? <p className="whitespace-pre-wrap">{String(poNotes)}</p> : null}
            <p className={poNotes ? "mt-3" : ""}>{so ? "Prepared" : "Ordered"} by <span className="font-semibold text-[#18181a]">{owner?.name ?? user.name}</span>{owner?.job_title ? `, ${owner.job_title}` : ""}</p>
            {owner?.email && <p>{owner.email}</p>}
            {!so && <p className="mt-2">Please quote PO number <span className="font-mono font-semibold text-[#18181a]">{number}</span> on your order confirmation, delivery note and invoice.</p>}
          </div>
          <dl className="space-y-1 rounded-xl border border-[#e3e2dd] p-4 tabular-nums">
            <div className="flex justify-between"><dt className="text-[#52514e]">Subtotal ({lines.length} items)</dt><dd>{m(subtotal)}</dd></div>
            {discount > 0 && <div className="flex justify-between"><dt className="text-[#52514e]">Discount ({discountPct}%)</dt><dd>−{m(discount)}</dd></div>}
            {tax > 0 && <div className="flex justify-between"><dt className="text-[#52514e]">Tax ({taxPct}%)</dt><dd>{m(tax)}</dd></div>}
            {extra > 0 && <div className="flex justify-between"><dt className="text-[#52514e]">{so ? "Handling charge" : "Shipping"}</dt><dd>{m(extra)}</dd></div>}
            <div className="mt-2 flex items-end justify-between border-t-2 border-[#18181a] pt-2"><dt className="font-semibold">{so ? "Order total" : "PO total"}</dt><dd className="text-2xl font-bold">{m(total)}</dd></div>
            <p className="text-right text-[11px] text-[#7b7a74]">{cur}</p>
          </dl>
        </section>

        <footer className="mt-8 border-t border-[#e3e2dd] pt-3 text-[11px] text-[#7b7a74]">
          {brand.document_footer && <p className="mb-1 whitespace-pre-wrap text-[#52514e]">{brand.document_footer}</p>}
          <p className="flex items-center gap-1.5">
            {so ? "Sales order" : "Purchase order"} {number}
          </p>
        </footer>

        {policy.length > 0 && (
          <>
            {/* On screen only: shows where the PDF starts a new page. */}
            <div data-pdf-skip className="-mx-3 my-8 border-t-2 border-dashed border-[#c9c8c2] pt-1 text-center text-[11px] text-[#9a9993]">Next page</div>
            <section data-pdf-page-break className="pt-1 text-[11.5px] leading-[1.45] text-[#2c2c2a]">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  {policyTitle && <h2 className="text-lg font-bold leading-snug text-[#18181a]">{policyTitle.text}</h2>}
                </div>
                <p className="shrink-0 text-right text-[11px] text-[#7b7a74]">{so ? "Sales order" : "Purchase order"} {number}</p>
              </div>
              <div className="mt-2 h-0.5 rounded-full" style={{ background: accent }} />
              <ol className="mt-3 space-y-1.5">
                {policyTerms.map((b, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="w-5 shrink-0 text-right font-semibold tabular-nums">{b.num}.</span>
                    <p className="text-justify">{b.head && <span className="font-semibold text-[#18181a]">{b.head} </span>}{b.body}</p>
                  </li>
                ))}
              </ol>
              {policyLines.length > 0 && (
                <div className="mt-4 border-t border-[#e3e2dd] pt-2 text-center text-[11px] text-[#52514e]">
                  {policyLines.map((t, i) => <p key={i}>{t}</p>)}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[#e3e2dd] p-3.5 text-xs leading-5">
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7b7a74]">{title}</p>
      {children}
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className="flex justify-between gap-3"><span className="text-[#7b7a74]">{k}</span><span className={strong ? "font-semibold" : ""}>{v}</span></div>;
}
