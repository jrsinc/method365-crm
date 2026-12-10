import "server-only";
import { get, run } from "./db";

/**
 * Terms printed on the page after every sales order (SO policy) and purchase order (PO policy).
 * Super Admins edit them in Settings → Configuration. Plain text, one paragraph per line:
 *   "# Title"              → the heading
 *   "1. Heading. Text …"   → a numbered term; the words before the first full stop are bold
 *   anything else          → a plain line (e.g. the address at the bottom)
 * An empty policy means no policy page is printed.
 */
export type PolicyKind = "sales_order" | "purchase_order";

export const POLICY_LABEL: Record<PolicyKind, string> = { sales_order: "SO policy", purchase_order: "PO policy" };

const KEY = (k: PolicyKind) => `policy.${k}`;

export const DEFAULT_POLICIES: Record<PolicyKind, string> = {
  sales_order: `# Jupiter Research Services — Terms and Conditions of Sale
1. Acceptance. These Terms govern all sales by Jupiter Research Services ("JRS") of comparator drugs, pharmaceutical products, medical devices, laboratory equipment and related services ("Products"). Ordering, accepting delivery or paying constitutes acceptance. Conflicting Buyer terms are rejected unless JRS agrees in writing.
2. Orders and Prices. Orders are subject to JRS acceptance and availability. Prices may change before acceptance and exclude freight, cold-chain shipping, installation and documentation unless invoiced. Comparator drug, cold-chain, special-order and lot-specific orders are non-cancellable.
3. Payment. Invoices are due per stated terms, or within 30 days. Late payments incur 1.5% per month (18% per year) or the legal maximum, whichever is less, plus attorneys' fees and collection costs. Buyer must pay in full regardless of reimbursement by any sponsor, insurer or third party.
4. Taxes. All taxes, duties and government charges (other than taxes on JRS income) are paid by Buyer.
5. Delivery and Risk. Unless otherwise specified, delivery is Ex-Works New Jersey (domestic and international). Title and risk pass on upon receipt of product at JRS. Buyer is importer of record and must comply with export and sanctions laws.
6. Claims. Damages, discrepancies and shortages must be reported within 48 hours of receipt for non-refrigerated Products and the same day for refrigerated Products; later claims are waived. JRS is not responsible for temperature excursions after delivery.
7. Returns and Recalls. Returns require written JRS authorization and a Return Authorization (RA) Number, in line with the PDMA, DSCSA and JRS policy. Products must be unopened, saleable, in date and in original packaging, and may incur a handling fee and partial credit. Comparator drugs and refrigerated, controlled, special-order, opened or installed items are not returnable. Buyer will keep lot and serial records and cooperate with any recall.
8. Compliance. Buyer holds all licenses and registrations needed to buy, import, store and use Products (including DEA registration where applicable) and will comply with all applicable laws, including the Anti-Kickback Statute and FCPA.
9. Comparator Drugs. Comparator drugs are sold only for approved clinical trials, bioequivalence studies or research, not for resale. Buyer is solely responsible for approvals, blinding, relabeling, repackaging, accountability and destruction; any manipulation voids JRS warranties. JRS does not guarantee specific lots or expiry dates.
10. Medical Devices and Laboratory Equipment. Devices must be used only for their cleared or approved use or under valid investigational authorization. Laboratory equipment is for research use only unless labeled otherwise. Buyer is responsible for installation, qualification, calibration, maintenance, traceability and required adverse event reporting.
11. Warranty. JRS is not the manufacturer of any Product. JRS warrants only clear title and labeled storage while in its possession, and passes through any Manufacturer warranty as Buyer's sole remedy. JRS DISCLAIMS ALL OTHER WARRANTIES, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE.
12. Limitation of Liability. JRS's liability on any claim, including product liability, shall not exceed the price of the Products giving rise to the claim. JRS SHALL NOT BE LIABLE FOR SPECIAL, INCIDENTAL, CONSEQUENTIAL OR PUNITIVE DAMAGES, INCLUDING LOST PROFITS OR STUDY DELAYS. Claims for design, manufacturing or labeling defects lie against the Manufacturer.
13. Indemnification and Hold Harmless. Buyer shall defend, indemnify and hold harmless JRS and its affiliates, officers, employees and agents from all claims, losses, damages, fines, costs and attorneys' fees arising from (a) any act or omission of Buyer, its agents, investigators, sites or sponsors; (b) the handling, storage, manipulation or use of Products after delivery; (c) any clinical study using Products, including injury or death of any subject; or (d) Buyer's breach of these Terms or any law. Buyer may not settle any claim binding JRS without its written consent.
14. Insurance. Buyer shall maintain products and clinical trial liability insurance of at least USD 5,000,000 per occurrence, naming JRS as additional insured where available.
15. Confidentiality. Buyer shall not disclose JRS pricing or other confidential information without JRS's written consent, except as required by item 4 or by law.
16. Force Majeure. JRS is not liable for delays caused by events beyond its reasonable control, including Manufacturer shortages, recalls, regulatory action and carrier failures.
17. Governing Law. These Terms are governed by the laws of the State of [State], without regard to conflict-of-laws rules, with exclusive venue in [County, State]. Unenforceable provisions do not affect the rest.
Jupiter Research Services · 3 Kellogg Ct, Ste 10, Edison, NJ 08817
projects@jrsllc.com · www.jrsllc.com`,

  purchase_order: `# Jupiter Research Services — Purchase Order Terms and Conditions
1. Acceptance. Each purchase order ("PO") issued by Jupiter Research Services ("JRS") for comparator drugs, pharmaceutical products, medical devices, laboratory equipment or related services ("Products") is governed by these Terms. Supplier accepts the PO, and these Terms, by signing, acknowledging, shipping or performing, whichever comes first. Supplier's quotation, invoice or other terms are rejected unless JRS agrees in a signed writing.
2. Prices and Invoicing. Prices on the PO are fixed and include packaging, documentation and, unless stated otherwise, freight. No price increase or additional charge applies without a written PO change from JRS. Invoices must quote the PO number and lot details. Payment is due as per the agreed terms. Payment shall be made upon confirmation of product acceptance and receipt of a correct invoice or proforma invoice. JRS reserves the right to set off any amounts owed by the Supplier to JRS against payments due to the Supplier.
3. Taxes. Supplier is responsible for all taxes, duties and fees on its income, workforce and export of Products. Sales and use taxes legally due from JRS must be stated separately on the invoice.
4. Delivery. Time is of the essence. Unless the PO states otherwise, delivery is DDP JRS facility (Incoterms 2020) on the date specified. Supplier must notify JRS immediately of any expected delay. If Supplier fails to deliver on time, JRS may cancel without liability and buy substitute Products, with any additional cost charged to Supplier.
5. Lot Approval, Packaging and Documentation. Products must be packed, labeled and shipped per Manufacturer specifications and applicable law, with temperature monitoring for temperature-controlled Products. Each shipment must be accompanied by a Certificate of Analysis (CoA) or Certificate of Conformity (CoC), unless otherwise agreed in writing by both parties. Regulatory compliance documentation such as DSCSA and FMD transaction information, packing list, and any required import or export documents. Unless the PO states otherwise, Products must have at least [12] months of remaining shelf life on delivery. Before processing or shipping any order, Supplier must submit the proposed lot or batch numbers and expiration dates to JRS in writing and obtain written approval from authorized JRS personnel. Products shipped from an unapproved lot, batch or expiration date may be rejected and returned at Supplier's cost.
6. Title and Risk. Title and risk of loss pass to JRS only when JRS receives and accepts the Products at the delivery location.
7. Inspection and Rejection. JRS may inspect Products within a reasonable time after receipt and reject any that are nonconforming, damaged, short-dated, out of temperature range or missing documentation. Products delivered damaged, including damage in transit or temperature excursions, must be replaced by Supplier at its sole cost, including return and replacement freight and cold-chain shipping, within [5] business days of JRS's notice. Other rejected Products will be returned at Supplier's risk and cost for full credit or prompt replacement, at JRS's option. Payment does not mean acceptance.
8. Authorized Source and Authenticity. Supplier warrants that it is an authorized trading partner under the Drug Supply Chain Security Act or Falsified Medicines Directive Or local regulatory compliance as per the supply country and that all Products come directly from the Manufacturer or an authorized distributor or licensed accredited wholesaler. Products must be genuine, and must not be counterfeit, diverted, adulterated, misbranded or from gray-market sources.
9. Regulatory Compliance. Supplier will comply with all applicable laws, including the Federal Food, Drug, and Cosmetic Act, the DSCSA, EU Annex 13, or applicable local regulatory guidelines Good Distribution and Manufacturing Practices, ISO 13485 for devices, export control and sanctions laws, the Anti-Kickback Statute and the FCPA. Supplier warrants that it and its personnel are not debarred, excluded or sanctioned by any government authority.
10. Warranties. Supplier warrants that Products: conform to the PO, specifications, labeling and regulatory approvals; are merchantable, fit for their intended purpose, and free from defects in design, materials and workmanship; are free of liens; and do not infringe any third-party intellectual property. These warranties survive delivery and extend to JRS's customers.
11. Recalls and Quality Notices. Supplier will notify JRS within 24 hours of any recall, field safety notice, adverse event, regulatory action or quality issue affecting Products. Supplier will bear all costs of any recall or replacement caused by Supplier or the Manufacturer.
12. Changes and Cancellation. JRS may change or cancel any PO before shipment by written notice. JRS may cancel at any time for Supplier's breach or insolvency without liability.
13. Indemnification and Hold Harmless. Supplier shall defend, indemnify and hold harmless JRS, its affiliates and customers, and their officers, employees and agents, from all claims, losses, damages, fines, costs and attorneys' fees arising from: (a) defective, nonconforming, counterfeit or diverted Products; (b) product liability claims, including bodily injury or death; (c) infringement of intellectual property; (d) recalls; or (e) any breach, negligence or violation of law by Supplier or its agents.
14. Limitation of JRS Liability. JRS's total liability under any PO shall not exceed the PO price of the Products concerned. JRS SHALL NOT BE LIABLE FOR SPECIAL, INCIDENTAL, CONSEQUENTIAL OR PUNITIVE DAMAGES, OR LOST PROFITS.
15. Insurance. Supplier shall maintain commercial general and products liability insurance of at least USD 5,000,000 per occurrence, naming JRS as additional insured, and shall provide certificates on request.
16. Confidentiality and Publicity. Supplier shall keep PO details, pricing, customer identities and any clinical study information confidential. Supplier shall not use JRS's name in any publicity without JRS's written consent.
17. Records and Audit. Supplier shall keep all transaction, traceability and quality records for at least six years and allow JRS or its customers to audit them on reasonable notice.
18. General. Supplier is excused from performance only for events beyond its reasonable control, and only if it notifies JRS promptly; JRS may cancel any affected PO. Supplier may not assign or subcontract a PO without JRS's written consent. These Terms are governed by the laws of the State of [State], without regard to conflict-of-laws rules, with exclusive venue in [County, State]. Unenforceable provisions do not affect the rest.
Jupiter Research Services · 3 Kellogg Ct, Ste 10, Edison, NJ 08817
projects@jrsllc.com · www.jrsllc.com`,
};

/** The current policy text: the saved one, or the default when it has never been saved. Empty = switched off. */
export function getPolicy(kind: PolicyKind): string {
  const saved = get<{ value: string }>("SELECT value FROM settings WHERE key = ?", KEY(kind))?.value;
  return saved ?? DEFAULT_POLICIES[kind];
}

export function isDefaultPolicy(kind: PolicyKind) {
  return getPolicy(kind).replace(/\r\n/g, "\n").trim() === DEFAULT_POLICIES[kind].trim();
}

export function savePolicy(kind: PolicyKind, text: string) {
  run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    KEY(kind), text.replace(/\r\n/g, "\n").trim().slice(0, 50_000));
}

export function resetPolicy(kind: PolicyKind) {
  run("DELETE FROM settings WHERE key = ?", KEY(kind));
}

export type PolicyBlock = { type: "title"; text: string } | { type: "term"; num: string; head: string; body: string } | { type: "line"; text: string };

/** Splits the policy text into a title, numbered terms and plain lines for printing. */
export function parsePolicy(text: string): PolicyBlock[] {
  const out: PolicyBlock[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) { out.push({ type: "title", text: line.replace(/^#+\s*/, "") }); continue; }
    const m = line.match(/^(\d+)[.)]\s+(.*)$/);
    if (m) {
      const rest = m[2];
      const h = rest.match(/^([^.]{1,80}\.)\s+(.*)$/);
      out.push({ type: "term", num: m[1], head: h ? h[1] : "", body: h ? h[2] : rest });
      continue;
    }
    out.push({ type: "line", text: line });
  }
  return out;
}
