export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? "method365 CRM";
/** Method365 provides the CRM as a service to each customer company. These credits are fixed: not set by env or settings. */
export const PROVIDER = "Method365";
export const PROVIDED_BY = "Provided by Method365";
export const PREPARED_BY = "Powered by Method365";
export const APP_VERSION = "v0.1.0";
/** Shown in a banner at the bottom of every page when set, e.g. "Demo environment". */
export const ENV_LABEL = process.env.NEXT_PUBLIC_ENV_LABEL ?? "Demo environment";

export const ROLES = {
  SUPER_ADMIN: "SUPER_ADMIN",
  SALES_MANAGER: "SALES_MANAGER",
  SALES_EXECUTIVE: "SALES_EXECUTIVE",
  MANAGEMENT: "MANAGEMENT",
} as const;
export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  SALES_MANAGER: "Sales Manager",
  SALES_EXECUTIVE: "Sales Executive",
  MANAGEMENT: "Management",
};

/**
 * Permissions
 *  records.read.all  – see every record (otherwise only records you own)
 *  records.write     – create / edit records (executives: own records only)
 *  records.assign    – change the owner of records
 *  bulk              – CSV import/export and bulk actions
 *  reports           – reports module
 *  forms.manage      – web forms module
 *  products.manage   – product catalogue
 *  admin             – users, security, numbering, currencies, audit log
 *  hr.manage         – HRM: see and manage every employee, leave request and attendance record
 */
export type Permission =
  | "records.read.all"
  | "records.write"
  | "records.assign"
  | "bulk"
  | "reports"
  | "forms.manage"
  | "products.manage"
  | "admin"
  | "hr.manage"
  // ERP (erp.method365sign.com). Keep identical to the ERP's src/lib/permissions.ts.
  | ErpPermission;

export const ERP_PERMISSIONS = [
  ["erp.view", "Open the ERP", "See stock, receipts, shipments and reports. Needed for everything else below."],
  ["erp.receive", "Receive goods", "Book receipts against purchase orders and returns, scan, print the Goods Receipt Report."],
  ["erp.store", "Put away and move stock", "Put away, move between bins and warehouses, count stock."],
  ["erp.ship", "Pick, pack and ship", "Pick lists, packing, shipping documents."],
  ["erp.qa", "QA release and checks", "Release or reject quarantined stock, second checks, QA approvals on ERP records."],
  ["erp.adjust", "Adjust stock", "Stock adjustments with a reason (above the set value they need approval)."],
  ["erp.approve", "Approve adjustments", "Approve stock adjustments above the set value."],
  ["erp.recall", "Recalls", "Put lots on recall hold, run recall and mock-recall reports."],
  ["erp.quality", "Quality events", "Complaints, deviations, spills and other quality records."],
  ["erp.facility", "Facility and equipment", "Cleaning, pest control, maintenance, calibration, security and continuity records."],
  ["erp.unblinded", "See unblinded data", "Treatment-arm and randomisation data for blinded studies. Give to unblinded staff only."],
  ["erp.settings", "ERP settings", "Warehouses, bins, units and other ERP set-up."],
] as const;
export type ErpPermission = (typeof ERP_PERMISSIONS)[number][0];

/** Database schema version (PRAGMA user_version), stamped at the end of migrate(). The ERP refuses to run on any
 *  other version. Raise it whenever a shared table changes, and release the matching ERP. */
export const SCHEMA_VERSION = 1;

export const ROLE_PERMISSIONS: Record<Role, Permission[] | "*"> = {
  SUPER_ADMIN: "*",
  SALES_MANAGER: [
    "records.write",
    "records.assign",
    "bulk",
    "reports",
    "forms.manage",
    "products.manage",
  ],
  SALES_EXECUTIVE: ["records.write"],
  MANAGEMENT: ["reports"],
};

/**
 * Record types that are assigned to someone (owner_id). People see the ones assigned to them or created by
 * them, managers also see their team's, and Super Admins see all. Table → audit entity name.
 */
export const CREATED_BY_TABLES: Record<string, string> = {
  leads: "leads", contacts: "contacts", accounts: "accounts", deals: "opportunities", quotes: "quotes",
  activities: "activities", cases: "cases", campaigns: "campaigns", sourcing_requests: "sourcing", documents: "documents",
  sales_orders: "sales-orders", purchase_orders: "purchase-orders",
};

/** The Method365 system account (seeded administrator). It's masked: hidden from people lists, "System" in logs. */
export const SYSTEM_ADMIN_EMAIL = "admin@method365.dev";
export const SYSTEM_NAME = "System";

export function roleCan(role: Role, perm: Permission) {
  const p = ROLE_PERMISSIONS[role];
  return p === "*" || p.includes(perm);
}

export const LEAD_STATUSES = ["New", "Contacted", "Qualified", "Proposal Sent", "Negotiation", "Won", "Lost", "Unqualified", "Converted"];
export const LEAD_SOURCES = ["Website", "Web Form", "Referral", "Cold Call", "Email Campaign", "Trade Show", "Partner", "Social Media", "Other"];
export const LEAD_RATINGS = ["Hot", "Warm", "Cold"];
export const DEAL_STAGES = ["Lead Generated", "Discovery", "Qualified", "Proposal Sent", "Negotiation", "Verbal Approval", "Won", "Lost"];
export const OPEN_STAGES = DEAL_STAGES.filter((s) => s !== "Won" && s !== "Lost");
export const STAGE_PROBABILITY: Record<string, number> = {
  "Lead Generated": 5, Discovery: 10, Qualified: 25, "Proposal Sent": 50, Negotiation: 70, "Verbal Approval": 90, Won: 100, Lost: 0,
};
export const FORECAST_CATEGORIES = ["Pipeline", "Best Case", "Commit", "Omitted"];
export const INDUSTRIES = ["Pharmaceuticals", "Biotech", "Healthcare", "Medical Devices", "Wholesaler", "Distributor", "Retail", "Manufacturing", "Research", "Technology", "Other"];
export const ACCOUNT_TYPES = ["Prospect", "Customer", "Partner", "Churned", "Distributor", "Supplier", "Other"];
export const CONTACT_STATUSES = ["Active", "Archived"];
/** Contact type; "+ Add new option" in the dropdown adds more. */
export const CONTACT_TYPES = ["Existing customer", "New lead", "Prospect", "Supplier contact", "Partner"];

export const CASE_TYPES = ["Service Request", "Complaint", "Information Request", "Follow-Up", "Quality Issue", "Technical"];
export const CASE_PRIORITIES = ["Low", "Medium", "High", "Urgent"];
/** Support tickets: a user reports a problem with the CRM to the Super Admins. */
export const TICKET_CATEGORIES = ["Problem / error", "Access / sign-in", "Wrong or missing data", "Outlook / email", "Feature request", "Question", "Other"];
export const TICKET_STATUSES = ["New", "In Progress", "Waiting for user", "Resolved", "Closed"];
export const CASE_STATUSES = ["New", "In Progress", "Awaiting Customer", "Awaiting Third Party", "Resolved", "Closed", "Cancelled"];
export const CAMPAIGN_TYPES = ["Conference", "Outreach", "Email Program", "Referral", "Webinar", "Paid Advertising", "Other"];
export const CAMPAIGN_STATUSES = ["Planned", "Active", "Paused", "Completed", "Cancelled"];
export const CAMPAIGN_CHANNELS = ["Email", "Phone", "SMS", "Post", "Event", "Online"];
export const APPROVAL_STATUSES = ["Pending", "Approved", "Rejected", "Changes Requested", "Withdrawn", "Expired"];
export const APPROVAL_ROLES = ["Sales Manager", "Super Admin", "Management"];
export const SOURCING_STATUSES = ["Draft", "Sent", "Responded", "No Bid", "Declined", "Awarded", "Cancelled", "Expired"];
export const SUPPLIER_CATEGORIES = ["Manufacturer", "Distributor", "Wholesaler", "Logistics", "Service Provider", "Other"];
export const SUPPLIER_STATUSES = ["Active", "Approved", "Under Review", "On Hold", "Blocked"];
export const DOCUMENT_CATEGORIES = ["Proposal", "Contract", "Invoice", "Presentation", "Report", "Other"];
export const DOCUMENT_ACCESS = ["Private", "Team", "Public"];
export const PRODUCT_TYPES = ["Product", "Machine", "Service", "Packaging", "Logistics", "Ancillary"];
export const PRODUCT_STATUSES = ["Active", "Discontinued", "Superseded", "On Hold", "Pending Approval"];
export const MIGRATION_ENTITIES = ["account", "contact", "lead", "opportunity", "email", "activity", "quote", "document", "referenceData"];
export const MIGRATION_STATUSES = ["Draft", "Trial load", "Reconciled", "Approved by the business", "Cut over", "Abandoned"];
export const PRICE_SEGMENTS = ["All customers", "Hospital", "Distributor", "Wholesaler", "Retail", "Government"];
/* ---------- HRM ---------- */
export const EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Contract", "Intern", "Consultant"];
export const EMPLOYEE_STATUSES = ["Active", "On probation", "On notice", "Left"];
/** Work from home: asked for and approved like leave, but it isn't time off. On those days the person can check in at the home address they gave. */
export const WFH = "Work from home";
export const LEAVE_TYPES = ["Paid leave", "Sick leave", "Casual leave", "Unpaid leave", WFH];
export const LEAVE_STATUSES = ["Pending", "Approved", "Rejected", "Cancelled"];
export const HOLIDAY_TYPES = ["Public holiday", "Company holiday", "Optional holiday"];
export const ATTENDANCE_STATUSES = ["Present", "Remote", "Half day", "Absent", "On leave"];
export const HR_DOC_TYPES = ["Offer letter", "Cover letter", "Job description", "Appointment letter", "Payslip", "Policy", "ID proof", "Other"];
/** What employees may upload for themselves; everything else is uploaded by their manager or HR. */
export const HR_DOC_SELF = ["Cover letter", "ID proof"];
export const EXPENSE_CATEGORIES = ["Travel", "Fuel", "Meals", "Accommodation", "Office supplies", "Internet / phone", "Client entertainment", "Training", "Medical", "Other"];

export const TASK_STATUSES = ["Open", "In Progress", "Done", "Cancelled"];
export const TASK_PRIORITIES = ["Low", "Normal", "High", "Urgent"];
/** A task's type. "General" and "Other" tasks don't need to be linked to a customer record. */
export const TASK_CATEGORIES = ["General", "Follow-up", "Call", "Meeting", "Email", "Other"];
export const ACTIVITY_TYPES = ["Call", "Email", "Meeting", "Note"];
/** A product's dosage form. "Other…" in the dropdown lets people type their own. */
/** Storage / shipping temperature a product needs (Product Master "Temp. requirement"). Other values can be typed. */
export const TEMP_REQUIREMENTS = [
  "Room temperature (15–25 °C)", "Controlled room temperature (20–25 °C)", "Cool (8–15 °C)", "Refrigerated (2–8 °C)",
  "Frozen (-25 to -15 °C)", "Deep frozen (below -60 °C)", "Do not freeze",
];

export const DOSAGE_FORMS = [
  "Tablet", "Film-coated tablet", "Capsule", "Oral solution", "Oral suspension", "Syrup", "Powder", "Granules",
  "Injection", "Solution for injection", "Powder for injection", "Pre-filled syringe", "Pre-filled pen", "Vial", "Infusion",
  "Cream", "Ointment", "Gel", "Eye drops", "Inhaler", "Nasal spray", "Patch", "Suppository",
];
/** An opportunity's next step. "Other…" in the dropdown lets people type their own. */
export const NEXT_STEPS = [
  "Send quote", "Send proposal", "Send samples", "Follow-up call", "Schedule meeting", "Schedule demo",
  "Pricing review", "Negotiate terms", "Legal review", "Await purchase order", "Close the deal",
];
export const SALES_ORDER_STATUSES = ["Draft", "Confirmed", "Partially shipped", "Shipped", "Invoiced", "Closed", "Cancelled"];
export const PURCHASE_ORDER_STATUSES = ["Draft", "Sent", "Confirmed", "Partially received", "Received", "Cancelled"];
export const QUOTE_STATUSES = ["Draft", "Submitted", "Approved", "Issued", "Pending Feedback", "Accepted", "Won", "Rejected", "Expired", "Withdrawn"];
export const WEB_FORM_FIELDS = ["first_name", "last_name", "email", "phone", "company", "title", "message"];
