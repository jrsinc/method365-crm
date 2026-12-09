"use server";

import { companyDeliverTo } from "../privacy";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "../auth/dal";
import { RESOURCES } from "../resources";
import { canCreate, canEdit, getRecord, insertRecord } from "../records";
import { get, run } from "../db";
import { audit } from "../audit";
import { confirmEdit } from "../auth/reauth";
import { orderLines, supplierCost, writeOrderLines, type OrderKind, type OrderLine } from "../orders";
import { connection, createDraft, mailActionsEnabled, textToHtml, type FileAttachment } from "../outlook";
import { purchaseOrderEmailTable } from "../order-mail";

/** Save an order's lines (the lines table on a sales order or purchase order). */
export async function saveOrderLines(kind: OrderKind, orderId: string, items: Partial<OrderLine>[], password: string) {
  const user = await requireUser();
  const def = RESOURCES[kind];
  const row = getRecord(def, user, orderId);
  if (!row || !canEdit(def, user, row)) return { ok: false, error: "You can't change this order." };
  if (!(await confirmEdit(user, password, kind, orderId))) return { ok: false, error: "That password isn't right. Nothing was changed." };
  const n = writeOrderLines(kind, orderId, Array.isArray(items) ? items : []);
  await audit(user, "order.lines", kind, orderId, { lines: n });
  revalidatePath(`/${kind}/${orderId}`);
  return { ok: true };
}

/**
 * "Create purchase order" on a sales order: a Draft PO to the chosen supplier for the ticked lines, priced at that
 * supplier's current price (else the Product Master supplier price), delivering to our own address (never the customer's).
 */
export async function createPurchaseOrder(salesOrderId: string, fd: FormData) {
  const user = await requireUser();
  const back = (msg: string): never => redirect(`/sales-orders/${salesOrderId}?msg=${encodeURIComponent(msg)}#purchase`);
  const so = getRecord(RESOURCES["sales-orders"], user, salesOrderId);
  if (!so) redirect("/sales-orders");
  if (!canCreate(RESOURCES["purchase-orders"], user)) back("Your role can't create purchase orders.");
  const supplierId = String(fd.get("supplier_id") ?? "");
  const supplier = supplierId ? get<{ id: string; name: string }>("SELECT id, name FROM suppliers WHERE id = ?", supplierId) : undefined;
  if (!supplier) back("Choose the supplier to order from.");
  const picked = new Set(fd.getAll("lines").map(String));
  const lines = orderLines("sales-orders", salesOrderId).filter((l) => picked.has(l.id));
  if (!lines.length) back("Tick at least one line to order.");
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "purchase-orders", null))) back("Not created: that password isn't right.");

  let currency: string | null = null;
  const poLines = lines.map((l) => {
    const c = supplierCost(supplier!.id, l.product_id);
    if (c?.currency && !currency) currency = c.currency;
    return { ...l, unit_price: c?.price ?? 0 };
  });
  const r = insertRecord(RESOURCES["purchase-orders"], user, {
    supplier_id: supplier!.id, sales_order_id: salesOrderId, deal_id: (so!.deal_id as string) ?? null, status: "Draft",
    order_date: new Date().toISOString().slice(0, 10), currency: currency ?? ((so!.currency as string) || null),
    incoterm: (so!.incoterm as string) ?? null, ship_to: companyDeliverTo(), owner_id: user.id,
  });
  if (!r.ok) back(`Couldn't create the purchase order: ${Object.values(r.errors ?? {})[0] ?? r.error ?? "unknown error"}`);
  const poId = (r as { id: string }).id;
  writeOrderLines("purchase-orders", poId, poLines);
  const unpriced = poLines.filter((l) => !l.unit_price).length;
  await audit(user, "create", "purchase-orders", poId, { from_sales_order: salesOrderId, supplier: supplier!.name, lines: poLines.length });
  revalidatePath(`/sales-orders/${salesOrderId}`);
  const po = get<{ number: string }>("SELECT number FROM purchase_orders WHERE id = ?", poId);
  redirect(`/purchase-orders/${poId}?msg=${encodeURIComponent(`Purchase order ${po?.number ?? ""} created for ${supplier!.name}.${unpriced ? ` ${unpriced} line${unpriced === 1 ? " has" : "s have"} no supplier price yet: enter the cost below.` : ""}`)}`);
}

const emails = (v: FormDataEntryValue | null) => String(v ?? "").split(/[;,\s]+/).map((x) => x.trim()).filter(Boolean);
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** "Email to supplier" on a purchase order: a draft in the user's Outlook with the PO table and the PO PDF. */
export async function draftPurchaseOrderEmail(poId: string, fd: FormData) {
  const user = await requireUser();
  const back = (msg: string): never => redirect(`/purchase-orders/${poId}?msg=${encodeURIComponent(msg)}#email`);
  const po = getRecord(RESOURCES["purchase-orders"], user, poId);
  if (!po) back("Purchase order not found.");
  if (!connection(user.id)) back("Connect your Outlook first (Outlook page), then try again.");
  if (!mailActionsEnabled(user.id)) back("Outlook hasn't allowed the CRM to create drafts yet. Click \"Allow drafts in Outlook\" on the Outlook page first.");
  const to = emails(fd.get("to")), cc = emails(fd.get("cc")), bcc = emails(fd.get("bcc"));
  if (!to.length) back("Not drafted: add the supplier's email in To.");
  const bad = [...to, ...cc, ...bcc].filter((e) => !validEmail(e));
  if (bad.length) back(`Not drafted: check these email addresses: ${bad.join(", ")}`);
  const subject = String(fd.get("subject") ?? "").trim().slice(0, 300) || `Purchase order ${String(po!.number ?? "")}`;
  const text = String(fd.get("body") ?? "").slice(0, 50_000);
  const marker = "[Product table]";
  const parts = text.split(marker);
  let html: string | undefined;
  if (fd.get("table") === "1") {
    const table = purchaseOrderEmailTable(po!);
    const trim = (p: string) => p.replace(/^\s*\n|\n\s*$/g, "");
    html = parts.length > 1 ? parts.map((p) => textToHtml(trim(p))).join(table) : textToHtml(text) + table;
  }
  const files: FileAttachment[] = [];
  const pdf = String(fd.get("pdf") ?? "");
  if (fd.get("attach") === "1") {
    if (!pdf.startsWith("JVBER")) back("Not drafted: the PO PDF couldn't be made. Try again, or untick \"Attach as PDF\".");
    if (pdf.length > 3_000_000) back("Not drafted: the PDF is too large to attach (over about 2 MB).");
    files.push({ name: `PO-${String(po!.number ?? poId).replace(/[^\w.-]+/g, "_")}.pdf`, contentType: "application/pdf", contentBytes: pdf });
  }
  let id: string | null = null;
  try {
    id = (await createDraft(user.id, { to, cc, bcc, subject, text: parts.join("").replace(/\n{3,}/g, "\n\n"), html }, files)).id;
  } catch (e) {
    back(`The draft couldn't be created: ${e instanceof Error ? e.message : "Outlook error"}`);
  }
  if (!id) back("Outlook didn't return the draft. Check your Drafts folder.");
  run("UPDATE purchase_orders SET email_draft_id = ?, status = CASE WHEN status = 'Draft' THEN 'Sent' ELSE status END, updated_at = datetime('now') WHERE id = ?", id, poId);
  await audit(user, "purchase_order.email_draft", "purchase-orders", poId, { to, pdf: files.length > 0 });
  revalidatePath(`/purchase-orders/${poId}`);
  redirect(`/outlook?f=drafts&m=${encodeURIComponent(id!)}&msg=${encodeURIComponent(`Purchase order email saved in your Drafts${files.length ? " with the PDF attached" : ""}. Check it and press Send.`)}`);
}
