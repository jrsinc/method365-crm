import { requireModule } from "@/lib/auth/dal";
import { all } from "@/lib/db";
import { HR_DOC_SELF, HR_DOC_TYPES } from "@/lib/config";
import { isHr } from "@/lib/hrm";
import { TEAM_SQL } from "@/lib/records";
import { deleteDocument, uploadDocument } from "@/lib/actions/hrm2";
import { str, type SP } from "@/lib/page-helpers";
import { date } from "@/lib/format";
import { FileInput } from "@/components/hrm/file-input";
import { Badge, Button, Card, Input, Label, LinkButton, Notice, PageHeader, Select } from "@/components/ui";

export const metadata = { title: "Documents" };

/** HR documents. Employees see only their own; managers their team's; HR everyone's. Downloads are permission-checked. */
export default async function HrDocuments({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("hr-documents");
  const hr = isHr(user.role);
  const people = hr
    ? all<{ id: string; name: string }>("SELECT id, name FROM users WHERE active = 1 AND is_system = 0 ORDER BY name")
    : all<{ id: string; name: string }>(`SELECT id, name FROM users WHERE id = ? OR id IN (${TEAM_SQL}) ORDER BY name`, user.id, user.id);
  const manager = hr || people.length > 1;
  const owner = str(sp, "owner"), type = str(sp, "type");
  const ids = people.map((p) => p.id);
  const where = ["d.deactivated_at IS NULL", hr ? "1=1" : `d.owner_id IN (${ids.map(() => "?").join(",")})`];
  const params: string[] = hr ? [] : ids;
  if (owner) { where.push("d.owner_id = ?"); params.push(owner); }
  if (type) { where.push("d.doc_type = ?"); params.push(type); }
  const docs = all<{ id: string; owner_id: string; employee: string; doc_type: string; title: string; notes: string | null; file_id: string; size: number; created_at: string; uploader: string | null; uploaded_by: string | null }>(
    `SELECT d.id, d.owner_id, u.name employee, d.doc_type, d.title, d.notes, d.file_id, f.size, d.created_at, b.name uploader, d.uploaded_by
       FROM hr_documents d JOIN users u ON u.id = d.owner_id JOIN hr_files f ON f.id = d.file_id LEFT JOIN users b ON b.id = d.uploaded_by
      WHERE ${where.join(" AND ")} ORDER BY d.created_at DESC LIMIT 500`, ...params);
  const types = hr ? HR_DOC_TYPES : manager ? HR_DOC_TYPES : HR_DOC_SELF;
  return (
    <div className="space-y-4">
      <PageHeader title="Documents" subtitle={hr ? "Everyone's HR documents." : manager ? "Your documents and your team's." : "Your HR documents. Only you, your manager and HR can open them."} crumbs={[{ href: "/hrm", label: "Home" }]} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}
      <Card title="Upload a document">
        <form action={uploadDocument} className="grid gap-3 md:grid-cols-2">
          {manager ? (
            <div><Label htmlFor="owner_id" required>Employee</Label>
              <Select id="owner_id" name="owner_id" defaultValue={owner || user.id} required>{people.map((p) => <option key={p.id} value={p.id}>{p.id === user.id ? `${p.name} (me)` : p.name}</option>)}</Select></div>
          ) : <input type="hidden" name="owner_id" value={user.id} />}
          <div><Label htmlFor="doc_type" required>Type</Label><Select id="doc_type" name="doc_type" required>{types.map((t) => <option key={t}>{t}</option>)}</Select></div>
          <div><Label htmlFor="title">Title</Label><Input id="title" name="title" placeholder="e.g. Offer letter, March 2026" maxLength={150} /></div>
          <div><Label htmlFor="file" required>File (JPG, PNG, WebP or PDF, up to 10 MB)</Label><FileInput id="file" name="file" required /></div>
          <div className="md:col-span-2"><Label htmlFor="notes">Notes</Label><Input id="notes" name="notes" maxLength={1000} /></div>
          <div className="md:col-span-2">
            <Button variant="primary" type="submit">Upload</Button>
            {!hr && <span className="ml-3 text-xs text-ink-3">For yourself you can upload a {HR_DOC_SELF.join(" or ").toLowerCase()}; other documents come from your manager or HR.</span>}
          </div>
        </form>
      </Card>
      <form className="flex flex-wrap items-end gap-3">
        {manager && <div><Label htmlFor="f_owner">Employee</Label><Select id="f_owner" name="owner" defaultValue={owner}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>}
        <div><Label htmlFor="f_type">Type</Label><Select id="f_type" name="type" defaultValue={type}><option value="">All types</option>{HR_DOC_TYPES.map((t) => <option key={t}>{t}</option>)}</Select></div>
        <Button type="submit">Filter</Button><LinkButton href="/hr-documents">Reset</LinkButton>
      </form>
      <Card pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b border-line text-left text-xs text-ink-2">
              <th className="px-4 py-2 font-medium">Document</th><th className="px-4 py-2 font-medium">Type</th><th className="px-4 py-2 font-medium">Employee</th>
              <th className="px-4 py-2 font-medium">Uploaded</th><th className="px-4 py-2 font-medium">Remove</th>
            </tr></thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id} className="border-b border-line align-top last:border-0 hover:bg-surface-2">
                  <td className="px-4 py-2">
                    <a href={`/api/hrm/file/${d.file_id}`} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">{d.title}</a>
                    <a href={`/api/hrm/file/${d.file_id}?download=1`} className="ml-2 text-xs text-ink-3 hover:text-accent">Download</a>
                    <span className="block text-xs text-ink-3">{Math.round(d.size / 1024)} KB{d.notes ? ` · ${d.notes}` : ""}</span>
                  </td>
                  <td className="px-4 py-2"><Badge>{d.doc_type}</Badge></td>
                  <td className="px-4 py-2">{d.employee}</td>
                  <td className="px-4 py-2 text-ink-2">{date(d.created_at)}{d.uploader ? ` by ${d.uploader}` : ""}</td>
                  <td className="px-4 py-2">
                    {(hr || d.uploaded_by === user.id) && (
                      <form action={deleteDocument.bind(null, d.id)} className="flex items-center gap-1">
                        <Input name="$confirm_password" type="password" placeholder="Password" aria-label={`Your password to remove ${d.title}`} required className="h-8 w-28" autoComplete="current-password" />
                        <Button size="sm" type="submit">Remove</Button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
              {!docs.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-ink-2">No documents.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
