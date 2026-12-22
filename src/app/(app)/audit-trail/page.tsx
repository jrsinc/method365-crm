import { redirect } from "next/navigation";
import Link from "@/components/link";
import { requireModule } from "@/lib/auth/dal";
import { all } from "@/lib/db";
import { hrNow, isHr } from "@/lib/hrm";
import { AUDIT_MODULES, actionLabel, auditCount, auditRows, canSeeAuditTrail, device, roleName, summary, type AuditFilter } from "@/lib/hrm-audit";
import { TEAM_SQL } from "@/lib/records";
import { dateTime } from "@/lib/format";
import { str, type SP } from "@/lib/page-helpers";
import { Badge, Button, Card, Input, Label, LinkButton, PageHeader, Select } from "@/components/ui";

export const metadata = { title: "Audit trail" };
const PAGE = 100;
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

/** Where an entry's record can be opened. */
const LINKS: Record<string, string> = {
  attendance: "/attendance", "leave-requests": "/leave-requests", "leave-policy": "/leave-policy", timesheet: "/timesheets", payslips: "/payslips", expense: "/expenses",
  asset: "/assets", "asset-request": "/asset-requests", "asset-ticket": "/asset-tickets", employees: "/directory", "work-locations": "/work-locations", projects: "/projects", playbook: "/training",
};

export default async function AuditTrail({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("audit-trail");
  if (!canSeeAuditTrail(user)) redirect("/forbidden");
  const today = hrNow().day;
  const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
  const f: AuditFilter = {
    from: isDay(str(sp, "from")) ? str(sp, "from") : weekAgo, to: isDay(str(sp, "to")) ? str(sp, "to") : today,
    employee: str(sp, "employee") || undefined, module: AUDIT_MODULES.includes(str(sp, "module")) ? str(sp, "module") : undefined,
    result: ["ok", "failed"].includes(str(sp, "result")) ? str(sp, "result") : undefined, q: str(sp, "q").slice(0, 100) || undefined,
  };
  const page = Math.max(1, Number(str(sp, "page")) || 1);
  const { n, failed } = auditCount(user, f);
  const rows = auditRows(user, f, PAGE, (page - 1) * PAGE);
  const pages = Math.max(1, Math.ceil(n / PAGE));
  const people = isHr(user.role)
    ? all<{ id: string; name: string }>("SELECT id, name FROM users WHERE is_system = 0 ORDER BY name")
    : all<{ id: string; name: string }>(`SELECT id, name FROM users WHERE is_system = 0 AND (id = ? OR id IN (${TEAM_SQL})) ORDER BY name`, user.id, user.id);
  const qs = (extra: Record<string, string>) => new URLSearchParams(Object.fromEntries(Object.entries({
    from: f.from, to: f.to, employee: f.employee ?? "", module: f.module ?? "", result: f.result ?? "", q: f.q ?? "", ...extra,
  }).filter(([, v]) => v))).toString();
  return (
    <div className="space-y-4">
      <PageHeader title="Audit trail"
        subtitle={`${n.toLocaleString()} entries${failed ? `, ${failed} failed` : ""}. ${isHr(user.role) ? "Everyone's HRM activity." : "Activity by and about you and your team."} Entries can't be edited or deleted.`}
        crumbs={[{ href: "/hrm", label: "Home" }]}
        actions={<LinkButton href={`/api/hrm/audit-csv?${qs({})}`} prefetch={false}>Export CSV</LinkButton>} />
      <form className="flex flex-wrap items-end gap-3">
        <div><Label htmlFor="from">From</Label><Input id="from" name="from" type="date" defaultValue={f.from} max={today} /></div>
        <div><Label htmlFor="to">To</Label><Input id="to" name="to" type="date" defaultValue={f.to} max={today} /></div>
        <div><Label htmlFor="employee">Employee</Label><Select id="employee" name="employee" defaultValue={f.employee ?? ""}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
        <div><Label htmlFor="module">Module</Label><Select id="module" name="module" defaultValue={f.module ?? ""}><option value="">All</option>{AUDIT_MODULES.map((m) => <option key={m}>{m}</option>)}</Select></div>
        <div><Label htmlFor="result">Result</Label><Select id="result" name="result" defaultValue={f.result ?? ""}><option value="">All</option><option value="ok">Success</option><option value="failed">Failed</option></Select></div>
        <div><Label htmlFor="q">Search</Label><Input id="q" name="q" defaultValue={f.q ?? ""} placeholder="Action, details, IP…" /></div>
        <Button type="submit">Filter</Button><LinkButton href="/audit-trail">Reset</LinkButton>
      </form>
      <Card pad={false}>
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[1150px] text-sm">
            <thead className="sticky top-0 z-10 bg-surface"><tr className="border-b border-line text-left text-xs text-ink-2">
              {["Time", "User", "Action", "Module", "Employee", "What changed", "Result", "IP · device"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((r) => {
                const base = r.entity ? LINKS[r.entity] : undefined;
                return (
                  <tr key={r.id} className="border-b border-line align-top last:border-0 hover:bg-surface-2">
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{dateTime(r.created_at)}</td>
                    <td className="px-3 py-2">{r.user_name ?? r.user_email ?? "System"}{r.role && r.user_name !== "System" ? <span className="block text-xs text-ink-3">{roleName(r.role)}</span> : null}</td>
                    <td className="px-3 py-2">{actionLabel(r.action)}{r.entity_id && base ? <Link href={`${base}/${r.entity_id}`} className="block text-xs text-accent hover:underline">Open record</Link> : null}</td>
                    <td className="px-3 py-2">{r.module}</td>
                    <td className="px-3 py-2">{r.subject_name ?? "—"}</td>
                    <td className="max-w-[320px] px-3 py-2 text-xs text-ink-2">{summary(r.detail)}</td>
                    <td className="px-3 py-2">{r.result === "failed" ? <><Badge tone="red">Failed</Badge>{r.error ? <span className="mt-1 block text-xs text-ink-2">{r.error}</span> : null}</> : <Badge tone="green">Success</Badge>}</td>
                    <td className="px-3 py-2 text-xs text-ink-2">{r.ip ?? "—"}<span className="block">{device(r.user_agent)}</span></td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-ink-2">No entries for these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-ink-2">Page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <LinkButton href={`/audit-trail?${qs({ page: String(page - 1) })}`}>Newer</LinkButton>}
            {page < pages && <LinkButton href={`/audit-trail?${qs({ page: String(page + 1) })}`}>Older</LinkButton>}
          </div>
        </div>
      )}
    </div>
  );
}
