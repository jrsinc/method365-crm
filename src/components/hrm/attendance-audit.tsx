import { all } from "@/lib/db";
import { BREAK_LABEL } from "@/lib/hrm-config";
import { dateTime } from "@/lib/format";
import { Badge, Card } from "../ui";

const KIND: Record<string, { label: string; tone?: "red" | "green" | "amber" | "blue" }> = {
  checkin: { label: "Checked in", tone: "green" }, checkout: { label: "Checked out", tone: "blue" },
  away: { label: "Left the location", tone: "red" }, back: { label: "Back at the location", tone: "green" },
  lost: { label: "Tracking lost", tone: "amber" }, found: { label: "Location received again", tone: "green" },
  break: { label: "Break" }, overrun: { label: "Break ran over", tone: "amber" }, ping: { label: "Location" },
};

/** Attendance record page: check-in/out snapshots, breaks and the location event log (for audit). */
export function AttendanceAudit({ id }: { id: string }) {
  const photos = all<{ id: string; kind: string; created_at: string }>("SELECT id, kind, created_at FROM hr_photos WHERE attendance_id = ? ORDER BY created_at", id);
  const breaks = all<{ kind: string; started_at: string; ended_at: string | null; minutes: number | null; overrun_notified: number }>(
    "SELECT kind, started_at, ended_at, minutes, overrun_notified FROM hr_breaks WHERE attendance_id = ? ORDER BY started_at", id);
  const events = all<{ id: number; at: string; kind: string; lat: number | null; lng: number | null; accuracy: number | null; distance_m: number | null; note: string | null }>(
    "SELECT id, at, kind, lat, lng, accuracy, distance_m, note FROM hr_location_events WHERE attendance_id = ? ORDER BY id DESC LIMIT 500", id);
  const important = events.filter((e) => e.kind !== "ping");
  const pings = events.length - important.length;
  return (
    <>
      <Card title="Face snapshots">
        {photos.length ? (
          <div className="flex flex-wrap gap-4">
            {photos.map((p) => (
              <figure key={p.id} className="space-y-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/hrm/photo/${p.id}`} alt={`${p.kind === "in" ? "Check-in" : "Check-out"} snapshot`} className="h-40 w-auto rounded-md border border-line object-cover" />
                <figcaption className="text-xs text-ink-3">{p.kind === "in" ? "Check-in" : "Check-out"} · {dateTime(p.created_at)}</figcaption>
              </figure>
            ))}
          </div>
        ) : <p className="text-sm text-ink-2">No snapshots (entered by hand, or the face check was off).</p>}
      </Card>
      {breaks.length > 0 && (
        <Card title={`Breaks (${breaks.length})`}>
          <ul className="space-y-1 text-sm">
            {breaks.map((b, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{BREAK_LABEL[b.kind] ?? b.kind}</span>
                <span className="text-ink-2">{dateTime(b.started_at)} – {b.ended_at ? dateTime(b.ended_at) : "still on break"}</span>
                {b.minutes != null && <span className="tabular-nums text-ink-2">{Math.round(b.minutes)} min</span>}
                {b.overrun_notified ? <Badge tone="amber">Over the limit</Badge> : null}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div id="log" className="scroll-mt-20">
      <Card title={`Location log (${important.length} events, ${pings} location updates)`} pad={false}>
        {events.length ? (
          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-surface"><tr className="border-b border-line text-left text-xs text-ink-2">
                <th className="px-4 py-2 font-medium">Time</th><th className="px-4 py-2 font-medium">Event</th>
                <th className="px-4 py-2 text-right font-medium">Distance</th><th className="px-4 py-2 text-right font-medium">GPS accuracy</th><th className="px-4 py-2 font-medium">Note</th>
              </tr></thead>
              <tbody>
                {events.map((e) => {
                  const k = KIND[e.kind] ?? { label: e.kind };
                  return (
                    <tr key={e.id} className="border-b border-line last:border-0">
                      <td className="whitespace-nowrap px-4 py-1.5 tabular-nums">{dateTime(e.at)}</td>
                      <td className="px-4 py-1.5">{k.tone ? <Badge tone={k.tone}>{k.label}</Badge> : <span className="text-ink-2">{k.label}</span>}</td>
                      <td className="px-4 py-1.5 text-right tabular-nums">{e.distance_m != null ? `${Math.round(e.distance_m)} m` : "—"}</td>
                      <td className="px-4 py-1.5 text-right tabular-nums">{e.accuracy != null ? `±${Math.round(e.accuracy)} m` : "—"}</td>
                      <td className="px-4 py-1.5 text-ink-2">
                        {e.note}
                        {e.lat != null && e.lng != null && (
                          <a className="ml-2 text-accent hover:underline" target="_blank" rel="noreferrer noopener" href={`https://www.openstreetmap.org/?mlat=${e.lat}&mlon=${e.lng}#map=17/${e.lat}/${e.lng}`}>Map</a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="p-4 text-sm text-ink-2">No location events.</p>}
      </Card>
      </div>
    </>
  );
}
