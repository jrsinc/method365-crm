import { redirect } from "next/navigation";
import Link from "@/components/link";
import { requireUser } from "@/lib/auth/dal";
import { all, get } from "@/lib/db";
import { canSeePersonal, isHr } from "@/lib/hrm";
import { savePersonal, type Contact } from "@/lib/actions/hrm";
import { audit } from "@/lib/audit";
import { str, type SP } from "@/lib/page-helpers";
import { dateTime } from "@/lib/format";
import { Badge, Button, Card, Input, Label, Notice, PageHeader, Select, Textarea } from "@/components/ui";

export const metadata = { title: "My details" };
const BLOOD = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

/** Personal and emergency details. Seen only by the employee, their own manager and HR; changed only by the employee and HR. */
export default async function MyDetails({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const targetId = str(sp, "user") || user.id;
  if (!canSeePersonal(user, targetId)) redirect("/forbidden");
  const target = get<{ id: string; name: string }>("SELECT id, name FROM users WHERE id = ? AND is_system = 0", targetId);
  if (!target) redirect("/forbidden");
  const self = targetId === user.id;
  const editable = self || isHr(user.role);
  if (!self) await audit(user, "personal.view", "personal-details", targetId, { employee: target.name });
  const row = get<{ blood_group: string | null; local_address: string | null; permanent_address: string | null; same_as_local: number; contacts: string | null; updated_at: string }>(
    "SELECT blood_group, local_address, permanent_address, same_as_local, contacts, updated_at FROM hr_personal WHERE user_id = ?", targetId);
  let contacts: Contact[] = [];
  try { contacts = JSON.parse(row?.contacts ?? "[]"); } catch { /* none */ }
  const complete = !!(row?.local_address && row.permanent_address && contacts.length);
  // Managers see their own team's; HR everyone's.
  const people = isHr(user.role)
    ? all<{ id: string; name: string; done: number }>(`SELECT u.id, u.name, (p.user_id IS NOT NULL) done FROM users u LEFT JOIN hr_personal p ON p.user_id = u.id WHERE u.active = 1 AND u.is_system = 0 AND u.id <> ? ORDER BY u.name`, user.id)
    : all<{ id: string; name: string; done: number }>(`SELECT u.id, u.name, (p.user_id IS NOT NULL) done FROM users u LEFT JOIN hr_personal p ON p.user_id = u.id WHERE u.active = 1 AND u.manager_id = ? ORDER BY u.name`, user.id);
  const slots = Array.from({ length: 5 }, (_, i) => contacts[i] ?? { name: "", relationship: "", phone: "", alt_phone: "", address: "" });

  return (
    <div className="max-w-5xl space-y-4">
      <PageHeader title={self ? "My details" : `${target.name}: personal details`}
        subtitle={self ? "Your blood group, addresses and family / emergency contacts. Only you, your manager and HR can see them." : "Personal details: visible only to the employee, their manager and HR."}
        crumbs={[{ href: "/hrm", label: "Home" }]} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      {!complete && <Notice tone="amber">{self ? "Please complete" : "Not complete:"} the local address, permanent address and at least one contact.</Notice>}
      <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
        <Card>
          <form action={savePersonal.bind(null, targetId)} className="space-y-5">
            <fieldset disabled={!editable} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div><Label htmlFor="blood_group">Blood group</Label>
                  <Select id="blood_group" name="blood_group" defaultValue={row?.blood_group ?? ""}><option value="">Not given</option>{BLOOD.map((b) => <option key={b}>{b}</option>)}</Select></div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><Label htmlFor="local_address" required>Local / current address</Label><Textarea id="local_address" name="local_address" rows={3} required defaultValue={row?.local_address ?? ""} /></div>
                <div>
                  <Label htmlFor="permanent_address">Permanent address</Label>
                  <Textarea id="permanent_address" name="permanent_address" rows={3} defaultValue={row?.same_as_local ? "" : row?.permanent_address ?? ""} placeholder="Leave empty if it's the same as the local address and tick the box" />
                  <label className="mt-1 flex items-center gap-2 text-sm"><input type="checkbox" name="same_as_local" defaultChecked={!!row?.same_as_local} /> Same as local address</label>
                </div>
              </div>
              <div className="space-y-3">
                <p className="text-sm font-semibold">Family / emergency contacts <span className="font-normal text-ink-3">(at least one, up to five)</span></p>
                {slots.map((c, i) => (
                  <div key={i} className="grid gap-2 rounded-md border border-line p-3 sm:grid-cols-4">
                    <div><Label htmlFor={`c${i}_name`} required={i === 0}>Name</Label><Input id={`c${i}_name`} name={`c${i}_name`} defaultValue={c.name} required={i === 0} /></div>
                    <div><Label htmlFor={`c${i}_relationship`} required={i === 0}>Relationship</Label><Input id={`c${i}_relationship`} name={`c${i}_relationship`} defaultValue={c.relationship} placeholder="Spouse, parent…" required={i === 0} /></div>
                    <div><Label htmlFor={`c${i}_phone`} required={i === 0}>Phone</Label><Input id={`c${i}_phone`} name={`c${i}_phone`} type="tel" defaultValue={c.phone} required={i === 0} /></div>
                    <div><Label htmlFor={`c${i}_alt_phone`}>Alternate phone</Label><Input id={`c${i}_alt_phone`} name={`c${i}_alt_phone`} type="tel" defaultValue={c.alt_phone} /></div>
                    <div className="sm:col-span-4"><Label htmlFor={`c${i}_address`}>Address</Label><Input id={`c${i}_address`} name={`c${i}_address`} defaultValue={c.address} /></div>
                  </div>
                ))}
              </div>
            </fieldset>
            {editable ? <Button variant="primary" type="submit">Save details</Button> : <p className="text-sm text-ink-2">Only {target.name.split(/\s+/)[0]} or HR can change these.</p>}
            {row && <p className="text-xs text-ink-3">Last saved {dateTime(row.updated_at)}</p>}
          </form>
        </Card>
        {people.length > 0 && (
          <Card title={isHr(user.role) ? "Everyone" : "Your team"} pad={false}>
            <ul className="max-h-[70vh] overflow-y-auto">
              {people.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 border-b border-line px-4 py-2 text-sm last:border-0">
                  <Link href={`/my-details?user=${p.id}`} className="truncate text-accent hover:underline">{p.name}</Link>
                  {p.done ? <Badge tone="green">Saved</Badge> : <Badge tone="amber">Missing</Badge>}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
