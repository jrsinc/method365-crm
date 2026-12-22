import Link from "@/components/link";
import { requireModule } from "@/lib/auth/dal";
import { date } from "@/lib/format";
import { activePeople, canManagePlaybooks, playbookState, playbooksFor, readCounts } from "@/lib/playbooks";
import { addPlaybook } from "@/lib/actions/playbooks";
import { str, type SP } from "@/lib/page-helpers";
import { Badge, Button, Card, Input, Label, Notice, PageHeader } from "@/components/ui";

export const metadata = { title: "Playbook training" };

const TONE = { Read: "green", "To read": "amber", "Updated: read again": "amber" } as const;

/** Playbook training: the company playbooks to read, with each person's progress. A Super Admin adds playbooks and sees who has read them. */
export default async function TrainingPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireModule("training");
  const hr = canManagePlaybooks(user);
  const books = playbooksFor(user.id);
  const counts = hr ? readCounts() : {};
  const people = hr ? activePeople() : 0;
  const done = books.filter((b) => playbookState(b) === "Read").length;
  return (
    <div className="max-w-5xl space-y-4">
      <PageHeader title="Playbook training" crumbs={[{ href: "/hrm", label: "Home" }]}
        subtitle={books.length ? `You've read ${done} of ${books.length} playbook${books.length === 1 ? "" : "s"}. Open each one, read it to the end, then confirm.` : "Company playbooks you need to read will appear here."} />
      {str(sp, "ok") && <Notice tone="green">{str(sp, "ok")}</Notice>}
      {str(sp, "msg") && <Notice tone="red">{str(sp, "msg")}</Notice>}

      <div className="grid gap-3 md:grid-cols-2">
        {books.map((b) => {
          const st = playbookState(b);
          return (
            <Link key={b.id} href={`/training/${b.id}`} className="group rounded-lg border border-line bg-surface p-4 transition-colors hover:border-accent">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold group-hover:text-accent">{b.title}</p>
                  {b.summary && <p className="mt-1 text-sm text-ink-2">{b.summary}</p>}
                </div>
                <Badge tone={TONE[st]}>{st}</Badge>
              </div>
              <p className="mt-3 text-xs text-ink-3">
                Version {b.version} · updated {date(b.updated_at)}
                {b.read_at && st === "Read" ? ` · you confirmed ${date(b.read_at)}` : ""}
                {hr ? ` · ${counts[b.id] ?? 0} of ${people} people have read it` : ""}
              </p>
            </Link>
          );
        })}
        {!books.length && <p className="rounded-lg border border-dashed border-line p-6 text-sm text-ink-3 md:col-span-2">No playbooks yet.{hr ? " Add the first one below." : ""}</p>}
      </div>

      {hr && (
        <Card title="Add a playbook">
          <form action={addPlaybook} className="grid gap-3 md:grid-cols-2">
            <div><Label htmlFor="title" required>Title</Label><Input id="title" name="title" required maxLength={150} placeholder="e.g. Clinical Trial Supply Playbook" /></div>
            <div><Label htmlFor="file" required>Playbook file (.html, up to 5 MB)</Label>
              <input id="file" name="file" type="file" accept=".html,.htm,text/html" required className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-line file:bg-surface-2 file:px-3 file:py-1.5 file:text-sm" /></div>
            <div className="md:col-span-2"><Label htmlFor="summary">Short description</Label><Input id="summary" name="summary" maxLength={500} placeholder="What it covers and who should read it" /></div>
            <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="notify" defaultChecked /> Tell everyone in the HRM there&apos;s a new playbook to read (notification, no email)</label>
            <div className="md:col-span-2"><Button variant="primary" type="submit">Add playbook</Button>
              <span className="ml-3 text-xs text-ink-3">The page is shown inside the HRM exactly as it is, with its own links and search.</span></div>
          </form>
        </Card>
      )}
    </div>
  );
}
