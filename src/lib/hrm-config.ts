/**
 * HRM settings, from environment variables (.env.local on the server). Safe to import anywhere.
 *  FACE_REQUIRED          1 (default) = a face check on every check-in and check-out; 0 = location only
 *  FACE_THRESHOLD         how close a face must be to the enrolled one (default 0.5; lower is stricter)
 *  TRACKING_TIMEOUT_MIN   "tracking lost" alert after this many minutes without a location (default 15)
 *  DEFAULT_PAID_LEAVE     paid leave days per year when an employee record doesn't say (default 18)
 *  LUNCH_BREAK_MAX_MIN    lunch break limit in minutes (default 60)
 *  SHORT_BREAK_MAX_MIN    short break limit in minutes (default 15)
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
  /** How often the browser sends its location while checked in. */
  pingSeconds: 60,
};

export const BREAK_LABEL: Record<string, string> = { lunch: "Lunch break", short: "Short break" };

/** Expense claim statuses and their badge colours. */
export const EXPENSE_TONE: Record<string, "blue" | "green" | "red" | "amber" | "gray"> = { Submitted: "blue", Approved: "amber", Rejected: "red", Reimbursed: "green", Withdrawn: "gray" };
