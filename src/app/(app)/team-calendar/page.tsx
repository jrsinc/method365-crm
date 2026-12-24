import Link from "@/components/link";
import { requireUser } from "@/lib/auth/dal";
import { all } from "@/lib/db";
import { hrNow, isHr, myTeamIds } from "@/lib/hrm";
import { TEAM_SQL } from "@/lib/records";
import { ALL_COUNTRIES, COUNTRY_CODE, appliesTo, userCountries, userCountry, isWeeklyOff } from "@/lib/holidays";
import { str, type SP } from "@/lib/page-helpers";
import { Card, LinkButton, PageHeader, cx } from "@/components/ui";

export const metadata = { title: "Team calendar" };

/** Leave types get strong colours of their own; holidays use the same colours as the Holidays page. */
const LEAVE_STYLE: Record<string, { chip: string; dot: string }> = {
  "Paid leave": { chip: "bg-sky-500 text-white hover:bg-sky-600", dot: "bg-sky-500" },
  "Sick leave": { chip: "bg-orange-500 text-white hover:bg-orange-600", dot: "bg-orange-500" },
  "Casual leave": { chip: "bg-teal-500 text-white hover:bg-teal-600", dot: "bg-teal-500" },
  "Unpaid leave": { chip: "bg-slate-500 text-white hover:bg-slate-600", dot: "bg-slate-500" },
  "Work from home": { chip: "bg-emerald-100 text-emerald-900 ring-1 ring-inset ring-emerald-400 hover:bg-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-100", dot: "bg-emerald-400" },
};
const leaveStyle = (t: string) => LEAVE_STYLE[t] ?? { chip: "bg-indigo-500 text-white hover:bg-indigo-600", dot: "bg-indigo-500" };
const HOLIDAY_STYLE: Record<string, { cell: string; tag: string; dot: string }> = {
  "Public holiday": { cell: "bg-rose-50 dark:bg-rose-950/40", tag: "bg-rose-500 text-white", dot: "bg-rose-500" },
  "Company holiday": { cell: "bg-violet-50 dark:bg-violet-950/40", tag: "bg-violet-500 text-white", dot: "bg-violet-500" },
  "Optional holiday": { cell: "bg-amber-50 dark:bg-amber-950/40", tag: "bg-amber-400 text-amber-950", dot: "bg-amber-400" },
};
const holidayStyle = (t: string | null) => HOLIDAY_STYLE[t ?? ""] ?? HOLIDAY_STYLE["Company holiday"];
const WEEKEND = "bg-slate-100 dark:bg-slate-800/50";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Month banner colours, so each month looks different at a glance. */
const MONTH_BG = ["from-sky-500 to-indigo-500", "from-pink-500 to-rose-500", "from-emerald-500 to-teal-500", "from-lime-500 to-emerald-500", "from-amber-400 to-orange-500", "from-yellow-400 to-amber-500",
  "from-orange-500 to-red-500", "from-rose-500 to-fuchsia-500", "from-violet-500 to-purple-500", "from-orange-500 to-amber-600", "from-amber-600 to-rose-600", "from-indigo-500 to-sky-500"];

/** A month of approved leave for the team (HR: everyone), colour-coded by type, with holidays and weekends shaded. */
export default async function TeamCalendar({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const { day } = hrNow();
  const m = /^\d{4}-\d{2}$/.test(str(sp, "m")) ? str(sp, "m") : day.slice(0, 7);
  const [y, mo] = m.split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1)), last = new Date(Date.UTC(y, mo, 0));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const shift = (n: number) => { const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return iso(d).slice(0, 7); };
  const all_ = isHr(user.role);
  const ids = [...myTeamIds(user.id), ...all<{ id: string }>(TEAM_SQL, user.id).map((r) => r.id)];
  const leave = all<{ id: string; owner_id: string; name: string; leave_type: string; start_date: string; end_date: string; half_day: number }>(
    `SELECT l.id, l.owner_id, u.name, l.leave_type, l.start_date, l.end_date, l.half_day FROM hr_leave l JOIN users u ON u.id = l.owner_id
      WHERE l.status = 'Approved' AND l.deactivated_at IS NULL AND l.start_date <= ? AND l.end_date >= ?
        ${all_ ? "" : `AND l.owner_id IN (${ids.map(() => "?").join(",")})`} ORDER BY u.name`, iso(last), iso(first), ...(all_ ? [] : ids));
  // Holidays by country: each person gets their work location's country's holidays (plus all-country ones).
  const mine = userCountry(user.id);
  const countries = userCountries([...new Set(leave.map((l) => l.owner_id))]);
  type Hol = { date: string; name: string; type: string | null; country: string | null };
  const hols = new Map<string, Hol[]>();
  for (const h of all<Hol>("SELECT date, name, type, country FROM hr_holidays WHERE date BETWEEN ? AND ? AND deactivated_at IS NULL ORDER BY date", iso(first), iso(last)))
    hols.set(h.date, [...(hols.get(h.date) ?? []), h]);
  /** The holiday on that day that applies to a country (null: only all-country ones). */
  const holidayFor = (c: string, country: string | null) => hols.get(c)?.find((h) => appliesTo(h.country, country));
  const holidays = new Map([...hols.keys()].flatMap((c) => { const h = holidayFor(c, mine); return h ? [[c, h] as const] : []; }));
  const countryTag = (h: Hol) => h.country && h.country !== ALL_COUNTRIES ? ` (${COUNTRY_CODE[h.country] ?? h.country})` : "";
  // Weeks start on Monday.
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [...Array(lead).fill(null)];
  for (let d = 1; d <= last.getUTCDate(); d++) cells.push(iso(new Date(Date.UTC(y, mo - 1, d))));
  while (cells.length % 7) cells.push(null);
  // Days off are your own country's: Sunday in India, Saturday and Sunday elsewhere.
  const isWeekend = (c: string) => isWeeklyOff(c, mine);
  // Nobody is "on leave" on their own country's holiday or weekly day off.
  const onDay = (c: string) => leave.filter((l) => l.start_date <= c && l.end_date >= c && !holidayFor(c, countries.get(l.owner_id) ?? null) && !isWeeklyOff(c, countries.get(l.owner_id)));
  const types = [...new Set([...Object.keys(LEAVE_STYLE), ...leave.map((l) => l.leave_type)])];
  const days = cells.filter((c): c is string => !!c);
  const working = days.filter((c) => !isWeekend(c) && !holidays.has(c)).length;
  // Working from home isn't time off: it shows on the calendar but doesn't count as away.
  const offToday = day.startsWith(m) ? onDay(day).filter((l) => l.leave_type !== "Work from home") : [];
  const people = new Set(leave.filter((l) => l.leave_type !== "Work from home").map((l) => l.owner_id)).size;
  const thisMonth = m === day.slice(0, 7);

  return (
    <div className="space-y-4">
      <PageHeader title="Team calendar" subtitle={all_ ? "Approved leave for everyone." : "Approved leave for you, your team and your manager."} crumbs={[{ href: "/hrm", label: "Home" }]}
        actions={<div className="flex items-center gap-2">
          <LinkButton href={`/team-calendar?m=${shift(-1)}`}>‹ {MONTHS[(mo + 10) % 12].slice(0, 3)}</LinkButton>
          {!thisMonth && <LinkButton href="/team-calendar">This month</LinkButton>}
          <LinkButton href={`/team-calendar?m=${shift(1)}`}>{MONTHS[mo % 12].slice(0, 3)} ›</LinkButton>
          <LinkButton href="/holidays">Holidays</LinkButton>
        </div>} />

      <div className={cx("rounded-xl bg-gradient-to-r p-4 text-white shadow-sm", MONTH_BG[mo - 1])}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm/5 opacity-90">{y}</p>
            <h2 className="text-2xl font-bold">{MONTHS[mo - 1]}</h2>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            {[["Working days", working], ["Holidays", holidays.size], ["People on leave", people], ["Leave entries", leave.length]].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-white/20 px-3 py-1.5 backdrop-blur-sm"><p className="text-lg/6 font-bold">{v}</p><p className="text-xs opacity-90">{k}</p></div>
            ))}
          </div>
        </div>
        {thisMonth && (
          <p className="mt-3 text-sm">
            <span className="font-semibold">Off today: </span>
            {isWeekend(day) && !offToday.length ? "It's your weekly day off." : holidays.has(day) ? `Holiday: ${holidays.get(day)!.name}.` : offToday.length ? offToday.map((l) => `${l.name}${l.half_day ? " (½)" : ""}`).join(", ") : "Everyone is in."}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-2">
        {types.map((t) => <span key={t} className="inline-flex items-center gap-1.5"><span className={cx("size-3 rounded-sm", leaveStyle(t).dot)} />{t}</span>)}
        {Object.keys(HOLIDAY_STYLE).map((t) => <span key={t} className="inline-flex items-center gap-1.5"><span className={cx("size-3 rounded-full", HOLIDAY_STYLE[t].dot)} />{t}</span>)}
        <span className="inline-flex items-center gap-1.5"><span className={cx("size-3 rounded-sm border border-line", WEEKEND)} />Weekend</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-sm ring-2 ring-accent" />Today</span>
      </div>

      <Card pad={false}>
        <div className="overflow-x-auto">
          <div className="grid min-w-[760px] grid-cols-7 text-sm">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => (
              <div key={d} className={cx("border-b border-line px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide", i === 6 || (i === 5 && mine !== "India") ? "bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300" : "bg-surface-2 text-ink-2")}>{d}</div>
            ))}
            {cells.map((c, i) => {
              if (!c) return <div key={i} className="min-h-28 border-b border-r border-line bg-surface-2/40" />;
              const weekend = isWeekend(c);
              const h = holidays.get(c);
              const all_h = hols.get(c) ?? [];
              const on = onDay(c);
              const past = c < day;
              return (
                <div key={i} className={cx("min-h-28 border-b border-r border-line p-1.5", weekend ? WEEKEND : h ? holidayStyle(h.type).cell : "", c === day && "ring-2 ring-inset ring-accent")}>
                  <div className="flex items-center justify-between">
                    <span className={cx("grid size-6 place-items-center rounded-full text-xs font-semibold", c === day ? "bg-accent text-white" : weekend ? "text-slate-500" : past ? "text-ink-3" : "text-ink")}>{Number(c.slice(8))}</span>
                    {on.length > 0 && <span className="rounded-full bg-ink/10 px-1.5 text-[10px] font-semibold text-ink-2">{on.length} off</span>}
                  </div>
                  {all_h.map((x) => {
                    const yours = appliesTo(x.country, mine);
                    return <p key={x.name} title={`${x.name}${x.country && x.country !== ALL_COUNTRIES ? ` (${x.country} holiday)` : ""}`}
                      className={cx("mt-1 truncate rounded px-1.5 py-0.5 text-[11px] font-semibold", yours ? holidayStyle(x.type).tag : "border border-dashed border-line text-ink-2")}>{x.name}{countryTag(x)}</p>;
                  })}
                  {on.map((l) => (
                    <Link key={l.id} href={`/leave-requests/${l.id}`} title={`${l.name}: ${l.leave_type}${l.half_day ? " (half day)" : ""}`}
                      className={cx("mt-1 block truncate rounded px-1.5 py-0.5 text-[11px] font-medium", leaveStyle(l.leave_type).chip, past && "opacity-60")}>
                      {l.name}{l.half_day ? " (½)" : ""}
                    </Link>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    </div>
  );
}
