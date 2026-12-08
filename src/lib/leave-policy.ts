import "server-only";
import { get, run } from "./db";
import { HRM } from "./hrm-config";

/**
 * The company leave policy, set by a Super Admin: the policy text everyone sees on the leave pages, the default
 * paid and sick leave per year, and whether paid leave builds up month by month (10 a year = 0.83 after each
 * completed month) or is all available from 1 January. An employee record can still give one person a different
 * yearly number.
 */
export type LeavePolicy = { text: string; paidPerYear: number; sickPerYear: number; monthly: boolean; updatedAt: string | null; updatedBy: string | null };

const val = (k: string) => get<{ value: string }>("SELECT value FROM settings WHERE key = ?", `leave.${k}`)?.value ?? null;
const num = (v: string | null, d: number) => (v !== null && v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);

export function leavePolicy(): LeavePolicy {
  return {
    text: val("policy") ?? "",
    paidPerYear: num(val("paid_per_year"), HRM.defaultPaidLeave),
    sickPerYear: num(val("sick_per_year"), 10),
    monthly: val("accrue_monthly") !== "0",
    updatedAt: val("updated_at"),
    updatedBy: val("updated_by"),
  };
}

export function saveLeavePolicy(p: { text: string; paidPerYear: number; sickPerYear: number; monthly: boolean }, by: string, at: string) {
  const put = (k: string, v: string) => run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", `leave.${k}`, v);
  put("policy", p.text);
  put("paid_per_year", String(p.paidPerYear));
  put("sick_per_year", String(p.sickPerYear));
  put("accrue_monthly", p.monthly ? "1" : "0");
  put("updated_at", at);
  put("updated_by", by);
}

/** Whole months from `from` to `to` (YYYY-MM-DD): 15 Jan → 14 Feb is 0, 15 Jan → 15 Feb is 1. */
export function completedMonths(from: string, to: string) {
  if (to < from) return 0;
  const [y1, m1, d1] = from.split("-").map(Number), [y2, m2, d2] = to.split("-").map(Number);
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export type PaidAllowance = {
  /** Days a year for this person (their own number, or the company default). */
  yearly: number;
  /** Days available by `asOf`: yearly × completed months ÷ 12 when it builds up monthly, else the yearly number. */
  earned: number;
  monthly: boolean;
  /** Days added per completed month. */
  perMonth: number;
  months: number;
  /** When this year's counting starts: 1 January, or the joining date if they joined this year. */
  from: string;
};

/** Paid leave available to an employee on a day (counted within that day's calendar year). */
export function paidAllowance(userId: string, asOf: string): PaidAllowance {
  const p = leavePolicy();
  const emp = get<{ annual_leave_days: number | null; joining_date: string | null }>(
    "SELECT annual_leave_days, joining_date FROM hr_employees WHERE user_id = ? AND deactivated_at IS NULL", userId);
  const yearly = emp?.annual_leave_days ?? p.paidPerYear;
  const jan1 = `${asOf.slice(0, 4)}-01-01`;
  const joined = emp?.joining_date && /^\d{4}-\d{2}-\d{2}$/.test(emp.joining_date) ? emp.joining_date : null;
  const from = joined && joined > jan1 ? joined : jan1;
  if (!p.monthly) return { yearly, earned: joined && joined > asOf ? 0 : yearly, monthly: false, perMonth: round2(yearly / 12), months: 12, from };
  const months = Math.min(12, completedMonths(from, asOf));
  return { yearly, earned: Math.min(yearly, round2((yearly * months) / 12)), monthly: true, perMonth: round2(yearly / 12), months, from };
}

/** Sick leave per year for an employee: their own number, or the company default. */
export function sickAllowance(userId: string) {
  const own = get<{ sick_leave_days: number | null }>("SELECT sick_leave_days FROM hr_employees WHERE user_id = ? AND deactivated_at IS NULL", userId)?.sick_leave_days;
  return own ?? leavePolicy().sickPerYear;
}

/** "0.83", "1", "12.5" */
export const days = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
