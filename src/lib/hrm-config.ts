/**
 * HRM settings, from environment variables (.env.local on the server). Safe to import anywhere.
 *  FACE_REQUIRED          1 (default) = a face check on every check-in and check-out; 0 = location only
 *  FACE_THRESHOLD         how close a face must be to the enrolled one (default 0.5; lower is stricter)
 *  TRACKING_TIMEOUT_MIN   "tracking lost" alert after this many minutes without a location (default 15)
 *  DEFAULT_PAID_LEAVE     paid leave days per year when an employee record doesn't say (default 18)
 *  LUNCH_BREAK_MAX_MIN    lunch break limit in minutes (default 60)
 *  SHORT_BREAK_MAX_MIN    short break limit in minutes (default 15)
 *  ASSET_APPROVAL_DAYS    working days a manager has to decide an asset request before it's escalated (default 2)
 */
const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v != null && v.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : d;
};

export const HRM = {
  faceRequired: !["0", "false", "no", "off"].includes(String(process.env.FACE_REQUIRED ?? "1").trim().toLowerCase()),
  faceThreshold: num(process.env.FACE_THRESHOLD, 0.5),
  trackingTimeoutMin: num(process.env.TRACKING_TIMEOUT_MIN, 15),
  defaultPaidLeave: num(process.env.DEFAULT_PAID_LEAVE, 18),
  lunchMaxMin: num(process.env.LUNCH_BREAK_MAX_MIN, 60),
  shortMaxMin: num(process.env.SHORT_BREAK_MAX_MIN, 15),
  assetApprovalDays: Math.max(1, Math.round(num(process.env.ASSET_APPROVAL_DAYS, 2))),
  /** On a work-from-home day, how close to the home pin a check-in has to be. */
  homeRadiusM: Math.max(50, num(process.env.HOME_RADIUS_M, 150)),
  /** How often the browser sends its location while checked in. */
  pingSeconds: 60,
};

export const BREAK_LABEL: Record<string, string> = { lunch: "Lunch break", short: "Short break" };

/** Expense claim statuses and their badge colours. */
export const EXPENSE_TONE: Record<string, "blue" | "green" | "red" | "amber" | "gray"> = { Submitted: "blue", Approved: "amber", Rejected: "red", Reimbursed: "green", Withdrawn: "gray" };

/** How an expense was paid back (proof of payment). */
export const PAYMENT_METHODS = ["Bank transfer", "UPI", "Cheque", "Cash", "Card", "Payroll", "Other"];

/* ---------- assets ---------- */
export const ASSET_CATEGORIES = ["Laptop", "Desktop", "Monitor", "Mobile", "Tablet", "Keyboard / mouse", "Headset", "Printer", "Furniture", "Vehicle", "SIM card", "ID card", "Other"];
export const ASSET_CONDITIONS = ["New", "Good", "Fair", "Damaged"];
export const ASSET_SCOPES = ["Personal", "Team"];
export const ASSET_STATUS_TONE: Record<string, "blue" | "green" | "red" | "amber" | "gray"> = { Available: "green", Assigned: "blue", "In repair": "amber", Retired: "gray" };
export const ASSET_PRIORITIES = ["Low", "Normal", "High", "Urgent"];
export const ASSET_REQUEST_TONE: Record<string, "blue" | "green" | "red" | "amber" | "gray"> = { Pending: "amber", Approved: "blue", Fulfilled: "green", Rejected: "red", Withdrawn: "gray" };
/** Where an assigned asset is: waiting for the employee to confirm it arrived, confirmed, or the model number didn't match. */
export const RECEIPT_TONE: Record<string, "blue" | "green" | "red" | "amber" | "gray"> = { "Awaiting receipt": "amber", Received: "green", Mismatch: "red", Returned: "gray" };
export const TICKET_TYPES = ["Physical damage", "Not working", "Lost / stolen", "Needs service", "Other"];
export const TICKET_SEVERITIES = ["Low", "Medium", "High"];
export const TICKET_STATUS_TONE: Record<string, "blue" | "green" | "red" | "amber" | "gray"> = { Open: "red", "In progress": "amber", Resolved: "green", Closed: "gray" };
export const SEVERITY_TONE: Record<string, "blue" | "green" | "red" | "amber" | "gray"> = { Low: "gray", Medium: "amber", High: "red" };

/** Check-in location choice "Anywhere": no work location needed (Super Admin only). */
export const ANYWHERE = "anywhere";
export const ANYWHERE_LABEL = "Anywhere (home, travel, any place)";

/** Countries with their own holidays. Each work location has one; each holiday is for one, or for all countries. */
export const COUNTRIES = ["USA", "India"];
export const ALL_COUNTRIES = "All countries";
export const HOLIDAY_COUNTRY_OPTIONS = [ALL_COUNTRIES, ...COUNTRIES];
