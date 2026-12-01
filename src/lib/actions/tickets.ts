"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "../auth/dal";
import { RESOURCES } from "../resources";
import { getRecord } from "../records";
import { all, newId, run, tx } from "../db";
import { notify } from "../notify";
import { audit } from "../audit";

/**
 * A reply on a support ticket, by the person who raised it or a Super Admin. The other side is notified.
 * An admin's first reply moves a New ticket to In Progress; the user's reply moves "Waiting for user" back to In Progress.
 */
export async function replyToTicket(ticketId: string, fd: FormData) {
  const user = await requireUser();
  const back = (msg: string): never => redirect(`/tickets/${ticketId}?msg=${encodeURIComponent(msg)}#conversation`);
  const t = getRecord(RESOURCES.tickets, user, ticketId);
  if (!t) redirect("/tickets");
  const admin = user.role === "SUPER_ADMIN";
  if (!admin && t!.created_by !== user.id) back("Only the person who raised this ticket and the Super Admins can reply.");
  const body = String(fd.get("body") ?? "").trim().slice(0, 5000);
  if (!body) back("Write a reply first.");
  const next = admin
    ? (t!.status === "New" ? "In Progress" : null)
    : (t!.status === "Waiting for user" || t!.status === "Resolved" ? "In Progress" : null);
  tx(() => {
    run("INSERT INTO ticket_messages (id, ticket_id, user_id, body) VALUES (?, ?, ?, ?)", newId(), ticketId, user.id, body);
    run(`UPDATE tickets SET ${next ? "status = ?, " : ""}updated_at = datetime('now') WHERE id = ?`, ...(next ? [next, ticketId] : [ticketId]));
  });
  const label = `ticket ${String(t!.number ?? "")}: ${String(t!.subject ?? "")}`;
  const href = `/tickets/${ticketId}#conversation`;
  if (admin) {
    if (t!.created_by && t!.created_by !== user.id) notify(String(t!.created_by), `${user.name} replied to your ${label}`, href, { heading: "Reply to your support ticket", details: body.slice(0, 1500) });
  } else {
    const to = t!.assigned_to ? [String(t!.assigned_to)] : all<{ id: string }>("SELECT id FROM users WHERE role = 'SUPER_ADMIN' AND active = 1 AND is_system = 0").map((a) => a.id);
    for (const a of to) if (a !== user.id) notify(a, `${user.name} replied on ${label}`, href, { heading: "Reply on a support ticket", details: body.slice(0, 1500) });
  }
  await audit(user, "ticket.reply", "tickets", ticketId, next ? { status: next } : null);
  revalidatePath(`/tickets/${ticketId}`);
  back(next ? `Reply sent. The ticket is now ${next}.` : "Reply sent.");
}
