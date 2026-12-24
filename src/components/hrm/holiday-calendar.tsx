import Link from "@/components/link";
import type { SessionUser } from "@/lib/auth/session";
import { all } from "@/lib/db";
import { hrNow } from "@/lib/hrm";
import { ALL_COUNTRIES, COUNTRIES, COUNTRY_CODE, appliesSql, userCountry, weeklyOff } from "@/lib/holidays";
import { str, type SP } from "@/lib/page-helpers";
import { Icon } from "@/components/icons";
import { LinkButton, Notice, cx } from "@/components/ui";

type Holiday = { id: string; name: string; date: string; type: string | null; notes: string | null; country: string | null };

/** A small country tag (US, IN) on holidays that are for one country only. */
function CountryTag({ c }: { c: string | null }) {
  if (!c || c === ALL_COUNTRIES) return null;
  return <span title={`${c} holiday`} className="shrink-0 rounded bg-sky-100 px-1 text-[10px] font-semibold text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">{COUNTRY_CODE[c] ?? c}</span>;
}

/** Colours by holiday type; weekends, today and the person's own approved leave have their own. */
const TYPE_STYLE: Record<string, { cell: string; dot: string; badge: string }> = {
  "Public holiday": { cell: "bg-rose-500 text-white hover:bg-rose-600", dot: "bg-rose-500", badge: "bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200" },
  "Company holiday": { cell: "bg-violet-500 text-white hover:bg-violet-600", dot: "bg-violet-500", badge: "bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200" },
  "Optional holiday": { cell: "bg-amber-400 text-amber-950 hover:bg-amber-500", dot: "bg-amber-400", badge: "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200" },
};
const styleOf = (t: string | null) => TYPE_STYLE[t ?? ""] ?? TYPE_STYLE["Company holiday"];
const WEEKEND = "bg-slate-200/70 text-slate-500 dark:bg-slate-700/40 dark:text-slate-400";
const LEAVE = "bg-emerald-100 text-emerald-900 ring-1 ring-inset ring-emerald-400 dark:bg-emerald-900/40 dark:text-emerald-200";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const weekday = (s: string) => new Date(`${s}T00:00:00Z`).getUTCDay(); // 0 = Sunday
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const longDate = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** The Holidays page: a colour-coded year calendar, the year's list and what's coming up next. */
export function HolidayCalendar({ user, sp, canAdd }: { user: SessionUser; sp: SP; canAdd: boolean }) {
  const { day: today } = hrNow();
  const thisYear = Number(today.slice(0, 4));
  const y = Math.min(thisYear + 5, Math.max(thisYear - 5, Number(str(sp, "year")) || thisYear));
  // Holidays by country: you see your own country's (your work location) unless you pick another or "All".
  const mine = userCountry(user.id);
  const asked = str(sp, "country");
  const view = asked === "All" || COUNTRIES.includes(asked) ? asked : mine ?? "All";
  // Weekly days off of the country shown: Sunday in India, Saturday and Sunday elsewhere.
  const off = weeklyOff(view === "All" ? null : view);
  const where = view === "All" ? "" : ` AND ${appliesSql()}`;
  const vp = view === "All" ? [] : [view];
  const qs = (o: { year?: number; country?: string }) => {
    const p = new URLSearchParams();
    if (o.year) p.set("year", String(o.year));
    const c = o.country ?? (asked ? view : "");
    if (c) p.set("country", c);
    const s = p.toString();
    return `/holidays${s ? `?${s}` : ""}`;
  };
  const holidays = all<Holiday>(`SELECT id, name, date, type, notes, country FROM hr_holidays WHERE deactivated_at IS NULL AND substr(date, 1, 4) = ?${where} ORDER BY date, name`, String(y), ...vp);
  const byDate = new Map<string, Holiday[]>();
  for (const h of holidays) byDate.set(h.date, [...(byDate.get(h.date) ?? []), h]);
  // The person's own approved leave, so they can see it next to the holidays.
  const leave = all<{ start_date: string; end_date: string; leave_type: string }>(
    `SELECT start_date, end_date, leave_type FROM hr_leave WHERE owner_id = ? AND status = 'Approved' AND deactivated_at IS NULL
       AND start_date <= ? AND end_date >= ?`, user.id, `${y}-12-31`, `${y}-01-01`);
  const onLeave = new Map<string, string>();
  for (const l of leave) for (let d = l.start_date; d <= l.end_date && d <= `${y}-12-31`; d = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) onLeave.set(d, l.leave_type);

  // Counts for the summary.
  let weekends = 0, total = 0;
  for (let m = 0; m < 12; m++) for (let d = 1; d <= new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); d++) { total++; if (off.includes(weekday(iso(y, m, d)))) weekends++; }
  const weekdayHolidays = new Set(holidays.filter((h) => !off.includes(weekday(h.date))).map((h) => h.date)).size;
  const next = all<Holiday>(`SELECT id, name, date, type, notes, country FROM hr_holidays WHERE deactivated_at IS NULL AND date >= ?${where} ORDER BY date LIMIT 3`, today, ...vp);
  const countBy = (t: string) => holidays.filter((h) => (h.type ?? "Company holiday") === t).length;
  const msg = str(sp, "msg");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-semibold">Holidays {y}</h1>
        <div className="flex items-center overflow-hidden rounded-md border border-line">
          <Link href={qs({ year: y - 1 })} className="px-2.5 py-1.5 text-sm hover:bg-surface-2" aria-label={`${y - 1}`}>‹ {y - 1}</Link>
          <Link href={qs({})} className={cx("border-x border-line px-3 py-1.5 text-sm font-medium hover:bg-surface-2", y === thisYear && "bg-surface-2")}>This year</Link>
          <Link href={qs({ year: y + 1 })} className="px-2.5 py-1.5 text-sm hover:bg-surface-2" aria-label={`${y + 1}`}>{y + 1} ›</Link>
        </div>
        <div className="flex items-center overflow-hidden rounded-md border border-line" aria-label="Country">
          {[...COUNTRIES, "All"].map((c, i) => (
            <Link key={c} href={qs({ year: y === thisYear ? undefined : y, country: c })}
              className={cx("px-3 py-1.5 text-sm hover:bg-surface-2", i > 0 && "border-l border-line", view === c && "bg-accent text-accent-ink hover:bg-accent")}>
              {c === "All" ? "All countries" : c}{c === mine ? " (yours)" : ""}
            </Link>
          ))}
        </div>
        <LinkButton href="/holidays?view=table" variant="ghost">Table view</LinkButton>
        {canAdd && <LinkButton href="/holidays/new" variant="primary"><Icon name="plus" size={15} />Add holiday</LinkButton>}
      </div>
      {msg && <Notice tone="green">{msg}</Notice>}
      {!mine && <Notice tone="amber">You don&apos;t have a work location yet, so only holidays for all countries apply to you. HR sets it in your HR details (Work location).</Notice>}
      {view !== "All" && <p className="text-sm text-ink-2">Showing holidays for people at {view} work locations{view === mine ? " (yours)" : ""}, plus holidays for all countries. Working week: {off.length === 1 ? "Monday to Saturday" : "Monday to Friday"}.</p>}

      {/* Coming up and the year in numbers */}
      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-3">Coming up</p>
          {next.length ? (
            <ul className="space-y-2">
              {next.map((h, i) => {
                const n = dayDiff(today, h.date);
                return (
                  <li key={h.id} className="flex items-center gap-3">
                    <span className={cx("flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg text-white", styleOf(h.type).dot, h.type === "Optional holiday" && "text-amber-950")}>
                      <span className="text-[10px] font-medium uppercase leading-none">{MONTHS[Number(h.date.slice(5, 7)) - 1].slice(0, 3)}</span>
                      <span className="text-base font-bold leading-tight">{Number(h.date.slice(8, 10))}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link href={`/holidays/${h.id}`} className={cx("block truncate font-medium hover:underline", i === 0 && "text-base")}>{h.name}</Link>
                      <p className="flex items-center gap-1.5 text-xs text-ink-2">{longDate(h.date)} · {h.type ?? "Holiday"} <CountryTag c={h.country} /></p>
                    </div>
                    <span className={cx("shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold", n === 0 ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2")}>{n === 0 ? "Today" : n === 1 ? "Tomorrow" : `in ${n} days`}</span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-sm text-ink-3">No upcoming holidays have been added.</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[
            ["Holidays", holidays.length],
            ["On working days", weekdayHolidays],
            ["Weekly days off", weekends],
            ["Working days", total - weekends - weekdayHolidays],
          ].map(([l, v]) => (
            <div key={String(l)} className="rounded-lg border border-line bg-surface p-3">
              <p className="text-xs text-ink-3">{l}</p>
              <p className="text-2xl font-semibold tabular-nums">{v}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-surface px-4 py-2.5 text-xs">
        {Object.entries(TYPE_STYLE).map(([t, s]) => <span key={t} className="inline-flex items-center gap-1.5"><span className={cx("h-3 w-3 rounded", s.dot)} />{t} <span className="text-ink-3">({countBy(t)})</span></span>)}
        <span className="inline-flex items-center gap-1.5"><span className={cx("h-3 w-3 rounded", WEEKEND)} />Weekend</span>
        <span className="inline-flex items-center gap-1.5"><span className={cx("h-3 w-3 rounded", LEAVE)} />Your approved leave</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded ring-2 ring-accent" />Today</span>
        {canAdd && <span className="ml-auto text-ink-3">Click a free weekday to add a holiday on it.</span>}
      </div>

      {/* Year calendar */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {MONTHS.map((name, m) => {
          const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
          const lead = (weekday(iso(y, m, 1)) + 6) % 7; // Monday first
          const monthHolidays = holidays.filter((h) => Number(h.date.slice(5, 7)) === m + 1);
          const current = y === thisYear && m + 1 === Number(today.slice(5, 7));
          return (
            <section key={name} className={cx("rounded-lg border bg-surface p-3", current ? "border-accent" : "border-line")}>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="text-sm font-semibold">{name}</h2>
                {monthHolidays.length > 0 && <span className="text-xs text-ink-3">{monthHolidays.length} holiday{monthHolidays.length === 1 ? "" : "s"}</span>}
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-xs">
                {WD.map((w, i) => <span key={w} className={cx("pb-1 font-medium", off.includes((i + 1) % 7) ? "text-ink-3" : "text-ink-2")}>{w}</span>)}
                {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
                {Array.from({ length: days }, (_, i) => {
                  const d = iso(y, m, i + 1);
                  const w = weekday(d);
                  const hs = byDate.get(d);
                  const lv = onLeave.get(d);
                  const isToday = d === today;
                  const past = d < today;
                  const base = cx("flex aspect-square items-center justify-center rounded-md tabular-nums", isToday && "ring-2 ring-accent ring-offset-1 ring-offset-surface font-bold", past && !hs && "opacity-60");
                  if (hs) {
                    const title = hs.map((h) => `${h.name} (${h.type ?? "Holiday"}${h.country && h.country !== ALL_COUNTRIES ? `, ${h.country}` : ""})`).join(", ");
                    return <Link key={d} href={`/holidays/${hs[0].id}`} title={`${longDate(d)}: ${title}`} className={cx(base, styleOf(hs[0].type).cell, "font-semibold", past && "opacity-70")}>{i + 1}</Link>;
                  }
                  if (off.includes(w)) return <span key={d} title={`${longDate(d)}: weekend`} className={cx(base, WEEKEND)}>{i + 1}</span>;
                  if (lv) return <span key={d} title={`${longDate(d)}: your ${lv.toLowerCase()}`} className={cx(base, LEAVE)}>{i + 1}</span>;
                  return canAdd
                    ? <Link key={d} href={`/holidays/new?date=${d}${view !== "All" ? `&country=${encodeURIComponent(view)}` : ""}`} title={`Add a holiday on ${longDate(d)}`} className={cx(base, "hover:bg-surface-2")}>{i + 1}</Link>
                    : <span key={d} className={base}>{i + 1}</span>;
                })}
              </div>
              {monthHolidays.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-line pt-2 text-xs">
                  {monthHolidays.map((h) => (
                    <li key={h.id} className="flex items-center gap-2">
                      <span className={cx("h-2 w-2 shrink-0 rounded-full", styleOf(h.type).dot)} />
                      <span className="w-14 shrink-0 tabular-nums text-ink-2">{longDate(h.date).replace(/ \w+$/, "")}</span>
                      <Link href={`/holidays/${h.id}`} className="truncate hover:underline">{h.name}</Link>
                      <CountryTag c={h.country} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {/* The year as a list */}
      <section className="rounded-lg border border-line bg-surface">
        <h2 className="border-b border-line px-4 py-2.5 text-sm font-semibold">All holidays in {y}</h2>
        {holidays.length ? (
          <ul className="divide-y divide-line">
            {holidays.map((h) => {
              const n = dayDiff(today, h.date);
              const wd = weekday(h.date);
              return (
                <li key={h.id} className={cx("flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm", n < 0 && "opacity-60")}>
                  <span className="w-28 shrink-0 tabular-nums font-medium">{longDate(h.date)}</span>
                  <Link href={`/holidays/${h.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{h.name}</Link>
                  <span className="w-28 shrink-0 text-xs text-ink-2">{h.country && h.country !== ALL_COUNTRIES ? h.country : "All countries"}</span>
                  {off.includes(wd) && <span className={cx("rounded px-1.5 py-0.5 text-xs", WEEKEND)}>On a day off</span>}
                  <span className={cx("rounded px-1.5 py-0.5 text-xs font-medium", styleOf(h.type).badge)}>{h.type ?? "Holiday"}</span>
                  <span className="w-24 shrink-0 text-right text-xs text-ink-3">{n < 0 ? "Passed" : n === 0 ? "Today" : `in ${n} day${n === 1 ? "" : "s"}`}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-4 py-6 text-center text-sm text-ink-3">No holidays for {y} yet.{canAdd && <> <Link href="/holidays/new" className="text-accent hover:underline">Add the first one</Link>.</>}</p>
        )}
      </section>
    </div>
  );
}
