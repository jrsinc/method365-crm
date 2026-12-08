import Link from "@/components/link";
import type { SessionUser } from "@/lib/auth/session";
import { hrNow, myLeave } from "@/lib/hrm";
import { days, leavePolicy } from "@/lib/leave-policy";

/** Shown at the top of the leave pages: the company leave policy and the person's own paid leave so far this year. */
export function LeavePolicyCard({ user }: { user: SessionUser }) {
  const p = leavePolicy();
  const { day } = hrNow();
  const leave = myLeave(user.id, day);
  const paid = leave.balances[0];
  const sick = leave.balances.find((b) => b.type === "Sick leave");
  const admin = user.role === "SUPER_ADMIN";
  return (
    <section className="mb-4 overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line bg-surface-2 px-4 py-3">
        <div>
          <p className="text-xs text-ink-3">Your paid leave available ({leave.year})</p>
          <p className="text-lg font-semibold tabular-nums">{days(Math.max(0, paid.allowance - paid.used))} <span className="text-sm font-normal text-ink-2">days</span></p>
        </div>
        <div className="text-sm text-ink-2">
          <p>{paid.monthly ? <>Builds up <b className="text-ink">{days(paid.perMonth ?? 0)}</b> a month: <b className="text-ink">{days(paid.allowance)}</b> of {days(paid.yearly)} built up so far</> : <><b className="text-ink">{days(paid.yearly)}</b> days for the year</>}</p>
          <p>Used {days(paid.used)}{paid.pending ? ` · ${days(paid.pending)} waiting for approval` : ""}{sick ? ` · Sick leave ${days(Math.max(0, sick.allowance - sick.used))} of ${days(sick.allowance)} left` : ""}</p>
        </div>
        <Link href="/leave-policy" className="ml-auto text-sm font-medium text-accent hover:underline">{admin ? "Edit leave policy" : "Read the full leave policy"}</Link>
      </div>
      {p.text ? (
        <details className="group px-4 py-3" open={p.text.length < 600}>
          <summary className="cursor-pointer text-sm font-semibold marker:text-ink-3">Company leave policy</summary>
          <div className="mt-2 max-h-72 overflow-auto whitespace-pre-line text-sm text-ink-2">{p.text}</div>
        </details>
      ) : (
        <p className="px-4 py-3 text-sm text-ink-3">{admin ? <>No leave policy yet. <Link href="/leave-policy" className="text-accent hover:underline">Add the company leave policy</Link> so everyone sees it here.</> : "The company leave policy hasn't been added yet."}</p>
      )}
    </section>
  );
}
