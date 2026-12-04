import Link from "@/components/link";
import { requireUser } from "@/lib/auth/dal";
import { AVAILABILITY, availability, hrNow, myTeamIds } from "@/lib/hrm";
import { str, type SP } from "@/lib/page-helpers";
import { AutoRefresh } from "@/components/hrm/auto-refresh";
import { Avatar, Card, PageHeader, cx } from "@/components/ui";

export const metadata = { title: "Who's available" };

/** Everyone's status right now, refreshed every 30 seconds. */
export default async function Availability({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { day } = hrNow();
  const team = str(sp, "team") === "1";
  const mine = myTeamIds(user.id);
  const people = availability(day).filter((p) => !team || mine.has(p.id));
  const status = str(sp, "status");
  const shown = status ? people.filter((p) => p.status === status) : people;
  const href = (patch: Record<string, string>) => {
    const q = new URLSearchParams({ ...(team ? { team: "1" } : {}), ...(status ? { status } : {}), ...patch });
    for (const [k, v] of [...q.entries()]) if (!v) q.delete(k);
    return `/availability${q.size ? `?${q}` : ""}`;
  };
  return (
    <div className="space-y-4">
      <AutoRefresh seconds={30} />
      <PageHeader title="Who's available" subtitle="Updates every 30 seconds." crumbs={[{ href: "/hrm", label: "Home" }]} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-md border border-line bg-surface p-0.5 text-xs font-medium">
          <Link href={href({ team: "" })} className={cx("rounded px-2.5 py-1", !team ? "bg-accent text-accent-ink" : "text-ink-2 hover:text-ink")}>Everyone</Link>
          <Link href={href({ team: "1" })} className={cx("rounded px-2.5 py-1", team ? "bg-accent text-accent-ink" : "text-ink-2 hover:text-ink")}>My team</Link>
        </div>
        <Link href={href({ status: "" })} className={cx("rounded-full border px-3 py-1 text-xs font-medium", !status ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2")}>All ({people.length})</Link>
        {AVAILABILITY.map((a) => {
          const n = people.filter((p) => p.status === a.key).length;
          return (
            <Link key={a.key} href={href({ status: a.key })} className={cx("rounded-full border px-3 py-1 text-xs font-medium", status === a.key ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:text-ink")}>
              {a.label} ({n})
            </Link>
          );
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((p) => {
          const a = AVAILABILITY.find((x) => x.key === p.status)!;
          return (
            <Card key={p.id}>
              <div className="flex items-start gap-3">
                <Avatar name={p.name} color={p.color} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="truncate text-xs text-ink-3">{[p.title, p.department].filter(Boolean).join(" · ") || "—"}</p>
                  <span className={cx("mt-2 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium", a.tone)}>{a.label}</span>
                  {(p.detail || p.location) && <p className="mt-1 text-xs text-ink-2">{[p.detail, p.location && `at ${p.location}`].filter(Boolean).join(" ")}</p>}
                </div>
              </div>
            </Card>
          );
        })}
        {!shown.length && <p className="text-sm text-ink-2">Nobody here.</p>}
      </div>
    </div>
  );
}
