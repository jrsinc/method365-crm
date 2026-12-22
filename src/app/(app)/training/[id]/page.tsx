import { notFound } from "next/navigation";
import { requireModule } from "@/lib/auth/dal";
import { date, dateTime } from "@/lib/format";
import { canManagePlaybooks, playbookFor, playbookReaders, playbookState } from "@/lib/playbooks";
import { commentOnPlaybook, confirmPlaybookRead, removePlaybook, updatePlaybook } from "@/lib/actions/playbooks";
import { str, type SP } from "@/lib/page-helpers";
import { btnClass, Button, Card, Input, Label, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";

export const metadata = { title: "Playbook" };

/** One playbook, shown in a frame (sandboxed by the server: see api/hrm/playbook), with the "I've read it" button. A Super Admin also sees who has read it and can replace or remove it. */
export default async function PlaybookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireModule("training");
  const book = playbookFor(id, user.id);
  if (!book) notFound();
  const hr = canManagePlaybooks(user);
  const st = playbookState(book);
  const readers = hr ? playbookReaders(id, book.version) : [];
  const read = readers.filter((r) => r.read_version === book.version);
  const notYet = readers.filter((r) => r.read_version !== book.version);
  return (
    <div className="space-y-4">
      <PageHeader title={book.title} crumbs={[{ href: "/hrm", label: "Home" }, { href: "/training", label: "Playbook training" }]}
        subtitle={`Version ${book.version} · updated ${date(book.updated_at)}${book.updated_by_name ? ` by ${book.updated_by_name}` : ""}`}
        actions={<><a href={`/api/hrm/playbook/${id}?full=1`} className={btnClass()}>Open full screen</a><LinkButton href="/training">All playbooks</LinkButton></>} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}

      <iframe src={`/api/hrm/playbook/${id}`} title={book.title}
        className="h-[calc(100vh-15rem)] min-h-[480px] w-full rounded-lg border border-line bg-white" />

      {st === "Read" ? (
        <div className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <p className="flex items-center gap-2 text-sm"><span className="grid h-6 w-6 place-items-center rounded-full bg-good text-white" aria-hidden>✓</span>
            <span><strong>Read successfully.</strong> <span className="text-ink-2">You confirmed this version on {dateTime(book.read_at)}.</span></span></p>
          <form action={commentOnPlaybook.bind(null, id)} className="space-y-2">
            <Label htmlFor="comment">Questions or comments on this playbook</Label>
            <Textarea id="comment" name="comment" rows={3} maxLength={2000} required placeholder="Something unclear, out of date or missing? It goes to the admin as a support ticket." />
            <Button type="submit">Send comment</Button>
          </form>
        </div>
      ) : (
        <form action={confirmPlaybookRead.bind(null, id)} className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <p className="text-sm text-ink-2">{st === "To read" ? "When you've read the whole playbook, tick the box and confirm. Your admin can see who has read it." : "This playbook was updated since you last read it. Please read it again and confirm."}</p>
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="read_ok" required className="h-4 w-4" /> I have read this playbook successfully</label>
          <div><Label htmlFor="comment">Comment (optional)</Label>
            <Textarea id="comment" name="comment" rows={3} maxLength={2000} placeholder="Questions or anything unclear? It goes to the admin as a support ticket." /></div>
          <Button variant="primary" type="submit">Confirm I&apos;ve read it</Button>
        </form>
      )}

      {hr && (
        <>
          <Card title={`Who has read it: ${read.length} of ${readers.length}`}>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-medium text-ink-3">Not read yet ({notYet.length})</p>
                <ul className="space-y-1 text-sm">
                  {notYet.map((r) => <li key={r.id}>{r.name}{r.department ? <span className="text-ink-3"> · {r.department}</span> : null}{r.read_version ? <span className="text-ink-3"> · read version {r.read_version}</span> : null}</li>)}
                  {!notYet.length && <li className="text-ink-3">Everyone has read it.</li>}
                </ul>
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-ink-3">Read ({read.length})</p>
                <ul className="space-y-1 text-sm">
                  {read.map((r) => <li key={r.id}>{r.name} <span className="text-ink-3">· {date(r.read_at)}</span></li>)}
                  {!read.length && <li className="text-ink-3">Nobody yet.</li>}
                </ul>
              </div>
            </div>
          </Card>

          <Card title="Change this playbook">
            <form action={updatePlaybook.bind(null, id)} className="grid gap-3 md:grid-cols-2">
              <div><Label htmlFor="title" required>Title</Label><Input id="title" name="title" required maxLength={150} defaultValue={book.title} /></div>
              <div><Label htmlFor="file">Upload a new copy (.html, optional)</Label>
                <input id="file" name="file" type="file" accept=".html,.htm,text/html" className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-line file:bg-surface-2 file:px-3 file:py-1.5 file:text-sm" />
                <p className="mt-1 text-xs text-ink-3">Current file: {book.file_name ?? "playbook.html"} ({Math.round(book.size / 1024)} KB). A new copy asks everyone to read it again.</p></div>
              <div className="md:col-span-2"><Label htmlFor="summary">Short description</Label><Input id="summary" name="summary" maxLength={500} defaultValue={book.summary ?? ""} /></div>
              <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="notify" defaultChecked /> If you upload a new copy, tell everyone to read it again (notification, no email)</label>
              <div className="md:col-span-2"><Button variant="primary" type="submit">Save</Button></div>
            </form>
          </Card>

          <Card title="Remove this playbook">
            <form action={removePlaybook.bind(null, id)} className="flex flex-wrap items-center gap-2">
              <Input name="$confirm_password" type="password" placeholder="Your password" aria-label="Your password to remove this playbook" required className="w-48" autoComplete="current-password" />
              <Button type="submit">Remove playbook</Button>
              <span className="text-xs text-ink-3">It disappears for everyone. The record of who read it stays in the audit trail.</span>
            </form>
          </Card>
        </>
      )}
    </div>
  );
}
