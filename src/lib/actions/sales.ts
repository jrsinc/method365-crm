"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "../auth/dal";
import { RESOURCES } from "../resources";
import { canEdit, getRecord, insertRecord } from "../records";
import { audit } from "../audit";
import { confirmEdit } from "../auth/reauth";
import { all, get, run, tx } from "../db";
import { erpConfigured, sendSalesOrder, type SalesOrderPayload } from "../erp";
import { writeOrderLines } from "../orders";
import { discountDeciders, discountNeedsApproval, syncDiscountApproval } from "../discounts";
import { canReview } from "../reviews";
import { LINE_GOODS_SQL, type GoodsInfo } from "../goods";
import { notify } from "../notify";
import { writeQuoteItems, type QuoteItemInput } from "../quote-lines";

/** A manager approves or rejects a quote's discount (password confirmed). */
export async function decideDiscount(quoteId: string, decision: "Approved" | "Rejected", fd: FormData) {
  const user = await requireUser();
  const back = (msg: string): never => redirect(`/quotes/${quoteId}?msg=${encodeURIComponent(msg)}`);
  const q = get<{ number: string | null; discount_pct: number | null; discount_status: string | null; discount_approval_id: string | null; owner_id: string | null; discount_requested_by: string | null }>(
    "SELECT number, discount_pct, discount_status, discount_approval_id, owner_id, discount_requested_by FROM quotes WHERE id = ?", quoteId);
  if (!q || q.discount_status !== "Pending" || !q.discount_approval_id) back("There's no discount waiting for approval on this quote.");
  const requester = q!.owner_id ?? q!.discount_requested_by;
  if (!(canReview(user, requester) || discountDeciders(quoteId).some((d) => d.id === user.id))) back("Only the quote owner's manager (or a Super Admin) can decide this discount.");
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "quotes", quoteId))) back("Nothing changed: that password isn't right.");
  const comment = String(fd.get("comment") ?? "").trim().slice(0, 1000) || null;
  const pct = Number(q!.discount_pct) || 0;
  tx(() => {
    run("UPDATE approvals SET status = ?, decided_by = ?, decided_at = datetime('now'), steps_done = 1, comment = ? WHERE id = ?", decision, user.id, comment, q!.discount_approval_id);
    run("UPDATE quotes SET discount_status = ?, discount_approved_pct = ? WHERE id = ?", decision, decision === "Approved" ? pct : null, quoteId);
    for (const to of new Set([q!.discount_requested_by, q!.owner_id].filter((x): x is string => !!x && x !== user.id))) {
      notify(to, `${user.name} ${decision === "Approved" ? "approved" : "rejected"} the ${pct}% discount on quote ${q!.number ?? ""}${comment ? `: ${comment}` : ""}`,
        `/quotes/${quoteId}`, { heading: decision === "Approved" ? "Discount approved" : "Discount rejected" });
    }
  });
  await audit(user, `discount.${decision.toLowerCase()}`, "quotes", quoteId, { pct, comment });
  revalidatePath("/", "layout");
  back(decision === "Approved" ? `Discount of ${pct}% approved.` : `Discount of ${pct}% rejected. The owner has been told.`);
}

export async function convertLead(leadId: string, fd: FormData) {
  const user = await requireUser();
  const lead = getRecord(RESOURCES.leads, user, leadId);
  if (!lead || !canEdit(RESOURCES.leads, user, lead) || lead.converted_contact_id) redirect("/forbidden");
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "leads", leadId))) redirect(`/leads/${leadId}?msg=${encodeURIComponent("Not converted: that password isn't right.")}`);

  const createDeal = fd.get("create_deal") === "1";
  const dealName = String(fd.get("deal_name") ?? "").trim() || `${lead.company ?? lead.__title} – new deal`;
  const amount = Number(fd.get("amount") ?? lead.estimated_value ?? 0) || null;
  const existingAccount = String(fd.get("account_id") ?? "");
  const owner = (lead.owner_id as string) ?? user.id;

  const result = tx(() => {
    let accountId: string | null = null;
    if (existingAccount && getRecord(RESOURCES.accounts, user, existingAccount)) accountId = existingAccount;
    else if (lead.company) {
      const found = get<{ id: string }>("SELECT id FROM accounts WHERE name = ? COLLATE NOCASE", String(lead.company));
      if (found) accountId = found.id;
      else {
        const a = insertRecord(RESOURCES.accounts, user, { name: String(lead.company), type: "Prospect", city: (lead.city as string) ?? null, country: (lead.country as string) ?? null, owner_id: owner });
        if (a.ok) accountId = a.id;
      }
    }
    const c = insertRecord(RESOURCES.contacts, user, {
      first_name: String(lead.first_name), last_name: (lead.last_name as string) ?? null, email: (lead.email as string) ?? null,
      phone: (lead.phone as string) ?? null, title: (lead.title as string) ?? null, account_id: accountId,
      city: (lead.city as string) ?? null, country: (lead.country as string) ?? null, description: (lead.description as string) ?? null, owner_id: owner,
    });
    if (!c.ok) throw new Error("Could not create contact");
    let dealId: string | null = null;
    if (createDeal) {
      const d = insertRecord(RESOURCES.opportunities, user, {
        name: dealName, account_id: accountId, contact_id: c.id, stage: "Qualification", amount, source: (lead.source as string) ?? null, owner_id: owner,
      });
      if (d.ok) dealId = d.id;
    }
    run(
      "UPDATE leads SET status = 'Converted', converted_contact_id = ?, converted_deal_id = ?, converted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
      c.id, dealId, leadId,
    );
    // Carry the lead's history over to the new contact.
    run("UPDATE activities SET related_type = 'contacts', related_id = ? WHERE related_type = 'leads' AND related_id = ?", c.id, leadId);
    run("UPDATE tasks SET related_type = 'contacts', related_id = ? WHERE related_type = 'leads' AND related_id = ?", c.id, leadId);
    return { contactId: c.id, dealId, accountId };
  });
  await audit(user, "lead.convert", "leads", leadId, result);
  revalidatePath("/", "layout");
  redirect(result.dealId ? `/opportunities/${result.dealId}` : `/contacts/${result.contactId}`);
}

/**
 * "Create sales order" on a Won/Accepted quote: a Sales Order in the CRM (SO-00001) with the quote's lines, prices,
 * addresses and terms. When an ERP is connected (lib/erp.ts) the order is also sent there. Only once per quote.
 */
export async function createSalesOrder(quoteId: string, fd: FormData) {
  const user = await requireUser();
  const back = (msg: string): never => redirect(`/quotes/${quoteId}?msg=${encodeURIComponent(msg)}`);
  const q = getRecord(RESOURCES.quotes, user, quoteId);
  if (!q || !canEdit(RESOURCES.quotes, user, q)) back("You can't create a sales order from this quote.");
  if (!["Won", "Accepted"].includes(String(q!.status))) back("A sales order can only be created when the quote is Won or Accepted.");
  const existing = get<{ id: string; number: string | null }>("SELECT id, number FROM sales_orders WHERE quote_id = ? AND status <> 'Cancelled'", quoteId);
  if (existing) redirect(`/sales-orders/${existing.id}?msg=${encodeURIComponent(`This quote already has sales order ${existing.number ?? ""}.`)}`);
  if (q!.so_status && !["Failed", "Waiting for ERP"].includes(String(q!.so_status))) back("A sales order has already been requested for this quote.");
  if (discountNeedsApproval(q!) && user.role === "SUPER_ADMIN") syncDiscountApproval(user, quoteId, { approve: true });
  else if (discountNeedsApproval(q!)) back(`Not sent: the ${Number(q!.discount_pct)}% discount is waiting for manager approval.`);
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "quotes", quoteId))) back("Not sent: that password isn't right.");

  const lines = all<{ description: string; product_id: string | null; sku: string | null; quantity: number; unit_price: number } & GoodsInfo>(
    `SELECT i.description, i.product_id, p.sku, i.quantity, i.unit_price, ${LINE_GOODS_SQL} FROM quote_items i LEFT JOIN products p ON p.id = i.product_id
     WHERE i.quote_id = ? ORDER BY i.position`, quoteId);
  if (!lines.length) back("Add line items to the quote before creating a sales order.");
  const contact = q!.contact_id ? get<{ email: string | null }>("SELECT email FROM contacts WHERE id = ?", String(q!.contact_id)) : undefined;
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  const order: SalesOrderPayload = {
    quote_id: quoteId, quote_number: (q!.number as string) ?? null, currency: (q!.currency as string) || "USD",
    total: q!.total as number | null, subtotal: q!.subtotal as number | null, discount_pct: q!.discount_pct as number | null, tax_pct: q!.tax_pct as number | null,
    account: { id: (q!.account_id as string) ?? null, name: (q!.account_id__label as string) ?? null },
    contact: { id: (q!.contact_id as string) ?? null, name: (q!.contact_id__label as string) ?? null, email: contact?.email ?? null },
    opportunity: { id: (q!.deal_id as string) ?? null, name: (q!.deal_id__label as string) ?? null },
    bill_to: (q!.bill_to as string) ?? null, ship_to: (q!.ship_to as string) ?? null, terms: (q!.terms as string) ?? null,
    lines, requested_by: { id: user.id, name: user.name, email: user.email }, requested_at: now,
  };

  // The sales order in the CRM, with its own copy of the quote's lines.
  const so = insertRecord(RESOURCES["sales-orders"], user, {
    account_id: (q!.account_id as string) ?? null, contact_id: (q!.contact_id as string) ?? null, deal_id: (q!.deal_id as string) ?? null,
    quote_id: quoteId, status: "Confirmed", order_date: now.slice(0, 10), currency: (q!.currency as string) ?? null,
    payment_terms: (q!.payment_terms as string) ?? null, incoterm: (q!.incoterm as string) ?? null,
    bill_to: (q!.bill_to as string) ?? null, ship_from: (q!.ship_from as string) ?? null, ship_to: (q!.ship_to as string) ?? null,
    discount_pct: Number(q!.discount_pct) || 0, tax_pct: Number(q!.tax_pct) || 0, handling_charge: (q!.handling_charge as number) ?? null,
    owner_id: (q!.owner_id as string) ?? user.id,
  });
  if (!so.ok) back(`Couldn't create the sales order: ${Object.values(so.errors ?? {})[0] ?? so.error ?? "unknown error"}`);
  const soId = (so as { id: string }).id;
  writeOrderLines("sales-orders", soId, lines.map((l) => ({ ...l, quantity: l.quantity, unit_price: l.unit_price })));
  const soNumber = get<{ number: string }>("SELECT number FROM sales_orders WHERE id = ?", soId)?.number ?? null;

  // Also to the ERP, when one is connected.
  let erpNote = "";
  if (erpConfigured()) {
    const r = await sendSalesOrder(order);
    if (r.ok) { run("UPDATE sales_orders SET erp_number = ? WHERE id = ?", r.soNumber, soId); erpNote = ` Sent to the ERP${r.soNumber ? ` as ${r.soNumber}` : ""}.`; }
    else erpNote = ` The ERP didn't take it: ${r.error}`;
  }
  run("UPDATE quotes SET so_status = 'Created', so_number = ?, so_requested_at = ?, so_requested_by = ?, so_message = NULL, updated_at = datetime('now') WHERE id = ?",
    soNumber, now, user.id, quoteId);
  insertRecord(RESOURCES.activities, user, {
    type: "Note", subject: `Sales order ${soNumber ?? ""} created from ${q!.number ?? "quote"}`.slice(0, 300), occurred_at: now,
    body: `Sales order ${soNumber ?? ""} with ${lines.length} line${lines.length === 1 ? "" : "s"}.${erpNote}`, owner_id: user.id,
  }, { related_type: "quotes", related_id: quoteId });
  await audit(user, "quote.sales_order", "quotes", quoteId, { sales_order: soNumber, erp: erpNote || undefined });
  revalidatePath(`/quotes/${quoteId}`);
  redirect(`/sales-orders/${soId}?msg=${encodeURIComponent(`Sales order ${soNumber ?? ""} created from quote ${q!.number ?? ""}.${erpNote} Next: create the purchase orders to your suppliers below.`)}`);
}

export type { QuoteItemInput } from "../quote-lines";

export async function saveQuoteItems(quoteId: string, items: QuoteItemInput[], password: string) {
  const user = await requireUser();
  const quote = getRecord(RESOURCES.quotes, user, quoteId);
  if (!quote || !canEdit(RESOURCES.quotes, user, quote)) return { ok: false, error: "Not allowed" };
  if (!(await confirmEdit(user, password, "quotes", quoteId))) return { ok: false, error: "That password isn't right. Nothing was changed." };
  const lines = writeQuoteItems(quoteId, items);
  await audit(user, "quote.items", "quotes", quoteId, { lines });
  revalidatePath("/", "layout");
  return { ok: true };
}
