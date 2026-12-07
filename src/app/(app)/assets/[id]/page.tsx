import { notFound } from "next/navigation";
import Link from "@/components/link";
import { requireModule } from "@/lib/auth/dal";
import { all } from "@/lib/db";
import { isHr } from "@/lib/hrm";
import { assetById, assetManager, assignablePeople, canManageFor, canSeeAsset } from "@/lib/hrm-assets";
import { ASSET_CONDITIONS, ASSET_STATUS_TONE, RECEIPT_TONE, TICKET_STATUS_TONE } from "@/lib/hrm-config";
import { assignAsset, confirmReceipt, returnAsset } from "@/lib/actions/hrm3";
import { date, dateTime, money2 } from "@/lib/format";
import { str, type SP } from "@/lib/page-helpers";
import { AssetPhoto } from "@/components/hrm/asset-tabs";
import { FileInput } from "@/components/hrm/file-input";
import { Badge, Button, Card, Input, Label, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";

export const metadata = { title: "Asset" };

export default async function AssetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireModule("assets");
  const a = assetById(id);
  if (!a || !canSeeAsset(user, a)) notFound();
  const manager = assetManager(user);
  const holder = a.holder_id === user.id;
  const canReturn = a.status === "Assigned" && !!a.holder_id && (isHr(user.role) || (manager && canManageFor(user, a.holder_id)));
  const history = all<{ id: string; person: string; assigned_at: string; by: string | null; status: string; received_at: string | null; received_model: string | null;
    received_condition: string | null; received_note: string | null; received_photo_id: string | null; returned_at: string | null; return_condition: string | null; return_note: string | null }>(
    `SELECT g.*, u.name person, b.name by FROM hr_asset_assignments g JOIN users u ON u.id = g.user_id LEFT JOIN users b ON b.id = g.assigned_by
      WHERE g.asset_id = ? ORDER BY g.assigned_at DESC`, id);
  const tickets = all<{ id: string; number: string | null; type: string; severity: string; status: string; created_at: string; person: string }>(
    "SELECT t.id, t.number, t.type, t.severity, t.status, t.created_at, u.name person FROM hr_asset_tickets t JOIN users u ON u.id = t.owner_id WHERE t.asset_id = ? ORDER BY t.created_at DESC", id);
  const current = a.status === "Assigned" ? history.find((h) => !h.returned_at) : undefined;
  // Managers see the history; the holder sees only their own rows.
  const visibleHistory = manager || isHr(user.role) ? history : history.filter((h) => h === current);
  // The holder doesn't see the recorded model and serial numbers until they've confirmed receipt: they must read them off the asset.
  const hideIds = holder && !manager && a.receipt !== "Received";
  const facts: [string, string][] = [
    ["Category", a.category], ["Model number", hideIds ? "Shown once you confirm receipt" : a.model_number], ["Serial number", hideIds ? "—" : a.serial_number ?? "—"], ["Condition", a.condition],
    ["Personal or team", `${a.scope} asset`], ["Location", a.location ?? "Not fixed to a site"], ["Held by", a.holder ?? "—"],
    ["Purchase date", a.purchase_date ? date(a.purchase_date) : "—"], ...(manager ? [["Cost", a.cost != null ? money2(a.cost, a.currency ?? "USD") : "—"] as [string, string]] : []),
  ];
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader title={`${a.tag} · ${a.name}`} subtitle={<span className="flex flex-wrap gap-2"><Badge tone={ASSET_STATUS_TONE[a.status]}>{a.status}</Badge>{a.receipt && a.receipt !== "Returned" ? <Badge tone={RECEIPT_TONE[a.receipt]}>{a.receipt}</Badge> : null}</span>}
        crumbs={[{ href: "/hrm", label: "Home" }, { href: manager ? "/assets?view=inventory" : "/assets", label: "Assets" }]}
        actions={<div className="flex gap-2">
          {holder && <LinkButton href={`/asset-tickets/new?asset=${id}`}>Report a problem</LinkButton>}
          {manager && <LinkButton href={`/assets/${id}/edit`}>Edit</LinkButton>}
        </div>} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}

      <Card>
        <div className="flex flex-col gap-4 sm:flex-row">
          <AssetPhoto fileId={a.photo_file_id} alt={a.name} className="h-40 w-40 shrink-0" />
          <dl className="grid flex-1 gap-3 text-sm sm:grid-cols-2">
            {facts.map(([k, v]) => <div key={k}><dt className="text-xs text-ink-3">{k}</dt><dd className="font-medium">{v}</dd></div>)}
            {a.notes && <div className="sm:col-span-2"><dt className="text-xs text-ink-3">Notes</dt><dd className="whitespace-pre-line">{a.notes}</dd></div>}
          </dl>
        </div>
      </Card>

      {holder && current && current.status !== "Received" && (
        <Card title="Confirm you've received it">
          <div id="receive" />
          {current.status === "Mismatch" && <div className="mb-3"><Notice tone="red">The model number you typed (&ldquo;{current.received_model}&rdquo;) didn&apos;t match our record. Your manager has been told. If it was a typo, confirm again.</Notice></div>}
          <form action={confirmReceipt.bind(null, id)} className="grid gap-4 sm:grid-cols-2">
            <div><Label htmlFor="model" required>Model number printed on it</Label><Input id="model" name="model" required maxLength={80} autoComplete="off" /></div>
            <div><Label htmlFor="serial">Serial number</Label><Input id="serial" name="serial" maxLength={80} autoComplete="off" /></div>
            <div><Label htmlFor="condition" required>Condition it arrived in</Label><Select id="condition" name="condition" defaultValue="New">{ASSET_CONDITIONS.map((c) => <option key={c}>{c}</option>)}</Select></div>
            <div><Label htmlFor="photo" required>Photo of the asset</Label><FileInput name="photo" id="photo" accept="image/jpeg,image/png,image/webp" capture required /></div>
            <div className="sm:col-span-2"><Label htmlFor="note">Note</Label><Textarea id="note" name="note" rows={2} /></div>
            <div className="sm:col-span-2"><Button variant="primary" type="submit">Confirm receipt</Button></div>
          </form>
        </Card>
      )}

      {manager && a.status === "Available" && (
        <Card title="Assign">
          <form action={assignAsset.bind(null, id)} className="flex flex-wrap items-end gap-3">
            <div className="min-w-64"><Label htmlFor="user_id" required>Give it to</Label><Select id="user_id" name="user_id" required defaultValue=""><option value="" disabled>Choose…</option>{assignablePeople(user).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
            <Button variant="primary" type="submit">Assign</Button>
          </form>
          <p className="mt-2 text-xs text-ink-3">They&apos;re notified and asked to confirm receipt with the model number and a photo.</p>
        </Card>
      )}

      {canReturn && (
        <Card title="Mark as returned">
          <form action={returnAsset.bind(null, id)} className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
            <div><Label htmlFor="rcondition" required>Condition</Label><Select id="rcondition" name="condition" defaultValue={a.condition}>{ASSET_CONDITIONS.map((c) => <option key={c}>{c}</option>)}</Select></div>
            <div><Label htmlFor="rnote">Note</Label><Input id="rnote" name="note" maxLength={1000} /></div>
            <Button type="submit">Mark returned</Button>
          </form>
          <p className="mt-2 text-xs text-ink-3">A damaged return goes to &ldquo;In repair&rdquo;; otherwise it&apos;s available again.</p>
        </Card>
      )}

      <Card title="Assignment history" pad={false}>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left text-xs text-ink-2">{["Employee", "Assigned", "Receipt", "Returned"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {visibleHistory.map((h) => (
              <tr key={h.id} className="border-b border-line align-top last:border-0">
                <td className="px-3 py-2 font-medium">{h.person}</td>
                <td className="px-3 py-2">{dateTime(h.assigned_at)}{h.by ? <span className="block text-xs text-ink-3">by {h.by}</span> : null}</td>
                <td className="px-3 py-2">
                  <Badge tone={RECEIPT_TONE[h.status] ?? "gray"}>{h.status === "Returned" ? (h.received_at ? "Received" : "Not confirmed") : h.status}</Badge>
                  {h.received_at && <span className="block text-xs text-ink-3">{dateTime(h.received_at)} · typed &ldquo;{h.received_model}&rdquo; · {h.received_condition}</span>}
                  {h.received_note && <span className="block text-xs text-ink-2">{h.received_note}</span>}
                  {h.received_photo_id && <a href={`/api/hrm/file/${h.received_photo_id}`} target="_blank" rel="noreferrer" className="text-xs text-accent hover:underline">Photo</a>}
                </td>
                <td className="px-3 py-2">{h.returned_at ? <>{dateTime(h.returned_at)}<span className="block text-xs text-ink-3">{h.return_condition}{h.return_note ? ` · ${h.return_note}` : ""}</span></> : "—"}</td>
              </tr>
            ))}
            {!visibleHistory.length && <tr><td colSpan={4} className="px-3 py-6 text-center text-ink-2">Not assigned yet.</td></tr>}
          </tbody>
        </table>
      </Card>

      {tickets.length > 0 && (
        <Card title="Damage tickets" pad={false}>
          <ul className="divide-y divide-line text-sm">
            {tickets.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <Link href={`/asset-tickets/${t.id}`} className="font-medium text-accent hover:underline">{t.number ?? "Ticket"}</Link>
                <span>{t.type}</span><Badge tone={TICKET_STATUS_TONE[t.status]}>{t.status}</Badge>
                <span className="ml-auto text-xs text-ink-3">{t.person} · {date(t.created_at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
