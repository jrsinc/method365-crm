"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "../auth/dal";
import { confirmEdit } from "../auth/reauth";
import { audit } from "../audit";
import { now } from "../db";
import { leavePolicy, saveLeavePolicy } from "../leave-policy";

const back = (k: "ok" | "msg", m: string): never => redirect(`/leave-policy?${k}=${encodeURIComponent(m)}`);

/** Super Admin: the company leave policy text and default yearly leave. Needs the password; recorded in the audit trail. */
export async function updateLeavePolicy(fd: FormData) {
  const user = await requireUser();
  if (user.role !== "SUPER_ADMIN") back("msg", "Only a Super Admin can change the leave policy.");
  if (!(await confirmEdit(user, fd.get("$confirm_password"), "leave-policy", null))) back("msg", "That password isn't right. Nothing was changed.");
  const text = String(fd.get("policy") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 20_000);
  const paid = Number(String(fd.get("paid_per_year") ?? "").trim());
  const sick = Number(String(fd.get("sick_per_year") ?? "").trim());
  if (!Number.isFinite(paid) || paid < 0 || paid > 365) back("msg", "Paid leave per year must be a number from 0 to 365.");
  if (!Number.isFinite(sick) || sick < 0 || sick > 365) back("msg", "Sick leave per year must be a number from 0 to 365.");
  const before = leavePolicy();
  const next = { text, paidPerYear: Math.round(paid * 100) / 100, sickPerYear: Math.round(sick * 100) / 100, monthly: fd.get("monthly") === "on" };
  saveLeavePolicy(next, user.name, now());
  await audit(user, "leave.policy", "leave-policy", null, {
    paid_per_year: { from: before.paidPerYear, to: next.paidPerYear }, sick_per_year: { from: before.sickPerYear, to: next.sickPerYear },
    monthly: { from: before.monthly, to: next.monthly }, policy_changed: before.text !== next.text,
  });
  revalidatePath("/", "layout");
  back("ok", "Leave policy saved. Balances now follow it.");
}
