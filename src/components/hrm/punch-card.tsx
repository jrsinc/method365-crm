"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "../link";
import { endBreak, punchIn, punchOut, startBreak, type PunchResult } from "@/lib/actions/hrm";
import { Button, Notice, Textarea, cx } from "../ui";
import { FaceCamera, type FaceShot } from "./face-camera";
import { getFix, TRACKING_EVENT, type TrackingEvent } from "./tracker";

export type PunchState = {
  status: "not_in" | "in" | "done";
  checkIn: string | null; checkOut: string | null; checkInAt: string | null;
  breakMinutes: number; netHours: number | null; location: string | null;
  /** Approved work from home today: check-in is allowed at the home address too. */
  wfhToday?: boolean;
  /** A Super Admin lets this person check in from anywhere. */
  anywhere?: boolean;
  openBreak: { kind: "lunch" | "short"; startedAt: string } | null; lunchTaken: boolean;
  faceRequired: boolean; enrolled: boolean; canLog: boolean;
  lunchMax: number; shortMax: number;
};

const utc = (ts: string) => Date.parse(`${ts.replace(" ", "T")}Z`);
const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** HRM home "My day": live clock, check in / out (location + face), breaks with a timer, and the tracking status. */
export function PunchCard({ s }: { s: PunchState }) {
  const router = useRouter();
  const [nowMs, setNow] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [camera, setCamera] = useState<null | { kind: "in" | "out"; fix: { lat: number; lng: number; accuracy: number } }>(null);
  const [writing, setWriting] = useState(false);
  const [update, setUpdate] = useState("");
  const [track, setTrack] = useState<TrackingEvent | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    const on = (e: Event) => setTrack((e as CustomEvent<TrackingEvent>).detail);
    window.addEventListener(TRACKING_EVENT, on);
    return () => { clearTimeout(first); clearInterval(t); window.removeEventListener(TRACKING_EVENT, on); };
  }, []);

  const finish = (r: PunchResult) => {
    setStep(null);
    if (!r.ok) { setErr(r.error ?? "That didn't work. Try again."); return; }
    setErr(null); setWriting(false); setUpdate("");
    router.refresh();
  };

  const send = (kind: "in" | "out", fix: { lat: number; lng: number; accuracy: number }, shot?: FaceShot) => {
    setStep(kind === "in" ? "Checking you in…" : "Checking you out…");
    start(async () => {
      const input = { ...fix, descriptor: shot?.descriptor ?? null, photo: shot?.photo ?? null, update };
      finish(kind === "in" ? await punchIn(input) : await punchOut(input));
    });
  };

  const punch = async (kind: "in" | "out") => {
    setErr(null);
    if (kind === "out" && update.trim().length < 10) { setErr("Write what you did today (at least 10 characters)."); return; }
    if (s.faceRequired && !s.enrolled) { setErr("Enrol your Face ID first."); return; }
    setStep("Finding your location…");
    try {
      const fix = await getFix();
      if (s.faceRequired) { setStep(null); setCamera({ kind, fix }); } else send(kind, fix);
    } catch (e) {
      setStep(null);
      setErr(e instanceof Error ? e.message : "Your location isn't available.");
    }
  };

  const breakAction = (fn: () => Promise<PunchResult>) => start(async () => finish(await fn()));

  const live = nowMs ?? 0;
  const brkMs = s.openBreak ? live - utc(s.openBreak.startedAt) : 0;
  const limit = s.openBreak ? (s.openBreak.kind === "lunch" ? s.lunchMax : s.shortMax) : 0;
  const over = s.openBreak && brkMs > limit * 60000;
  const workedMs = s.checkInAt && nowMs ? live - utc(s.checkInAt) - s.breakMinutes * 60000 - Math.max(0, brkMs) : 0;

  if (!s.canLog) return <p className="text-sm text-ink-2">Attendance isn&apos;t part of your access role.</p>;

  return (
    <div className="space-y-3">
      <p className="text-3xl font-semibold tabular-nums tracking-tight" suppressHydrationWarning>
        {nowMs ? new Date(nowMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—"}
      </p>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div><dt className="text-xs text-ink-3">In</dt><dd className="font-semibold tabular-nums">{s.checkIn ?? "—"}</dd></div>
        <div><dt className="text-xs text-ink-3">Out</dt><dd className="font-semibold tabular-nums">{s.checkOut ?? "—"}</dd></div>
        <div><dt className="text-xs text-ink-3">{s.status === "done" ? "Net hours" : "Worked"}</dt>
          <dd className="font-semibold tabular-nums" suppressHydrationWarning>{s.status === "done" ? (s.netHours ?? "—") : s.status === "in" ? clock(workedMs) : "—"}</dd></div>
      </dl>
      {s.location && s.status !== "not_in" && <p className="text-xs text-ink-3">At {s.location} · breaks {s.breakMinutes} min</p>}
      {s.anywhere && s.status === "not_in" && <p className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">You can check in from anywhere, at any time. Your location is recorded.</p>}
      {!s.anywhere && s.wfhToday && s.status === "not_in" && <p className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">You're working from home today: you can check in at the home address in your request.</p>}

      {s.status === "in" && (
        <div className={cx("rounded-md px-3 py-2 text-xs", track?.error ? "bg-danger-soft text-danger" : track?.away && !track.onBreak ? "bg-danger-soft text-danger" : "bg-surface-2 text-ink-2")} role="status">
          {!track ? "Sharing your location once a minute while you're checked in…"
            : track.error ? `${track.error} Your manager is alerted if your location stops arriving.`
            : track.onBreak ? "On a break: location alerts are paused."
            : track.away ? `You're away from ${track.location ?? "the work location"}${track.distance != null ? ` (about ${track.distance} m)` : ""}. Your manager has been told.`
            : `Location shared ${new Date(track.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}${track.location ? ` · at ${track.location}` : ""}${track.distance != null ? ` (${track.distance} m)` : ""}`}
        </div>
      )}

      {s.openBreak && (
        <div className={cx("rounded-md border px-3 py-2", over ? "border-danger bg-danger-soft" : "border-line bg-surface-2")}>
          <p className="text-xs text-ink-2">{s.openBreak.kind === "lunch" ? "Lunch break" : "Short break"} · limit {limit} min</p>
          <p className={cx("text-2xl font-semibold tabular-nums", over && "text-danger")} suppressHydrationWarning>{nowMs ? clock(brkMs) : "—"}</p>
          {over && <p className="text-xs text-danger">Over the limit: your manager has been told.</p>}
        </div>
      )}

      {err && <Notice tone="red">{err}{err.startsWith("Enrol") && <> <Link href="/face-id" className="font-medium underline">Open Face ID</Link></>}</Notice>}
      {step && <p className="text-sm text-ink-2" role="status">{step}</p>}

      {s.status === "not_in" && (
        <Button variant="primary" className="w-full" disabled={pending || !!step} onClick={() => punch("in")}>Check in</Button>
      )}

      {s.status === "in" && !writing && (
        <div className="grid grid-cols-2 gap-2">
          {s.openBreak ? (
            <Button className="col-span-2" variant="primary" disabled={pending} onClick={() => breakAction(endBreak)}>End break</Button>
          ) : (
            <>
              <Button disabled={pending || s.lunchTaken} title={s.lunchTaken ? "Lunch break already taken today" : undefined} onClick={() => breakAction(() => startBreak("lunch"))}>
                Lunch break{s.lunchTaken ? " (taken)" : ""}
              </Button>
              <Button disabled={pending} onClick={() => breakAction(() => startBreak("short"))}>Short break</Button>
            </>
          )}
          <Button className="col-span-2" variant="primary" disabled={pending} onClick={() => { setErr(null); setWriting(true); }}>Check out</Button>
        </div>
      )}

      {s.status === "in" && writing && (
        <div className="space-y-2">
          <label htmlFor="daily-update" className="text-sm font-medium">What did you do today?</label>
          <Textarea id="daily-update" rows={4} value={update} onChange={(e) => setUpdate(e.target.value)} placeholder="Calls made, tasks finished, what's next…" />
          <p className="text-xs text-ink-3">Sent to your manager. At least 10 characters ({update.trim().length}).</p>
          <div className="flex gap-2">
            <Button variant="primary" disabled={pending || !!step} onClick={() => punch("out")}>Check out now</Button>
            <Button onClick={() => setWriting(false)}>Back</Button>
          </div>
        </div>
      )}

      {s.status === "done" && <p className="text-sm text-ink-2">You&apos;re checked out for today.</p>}

      {camera && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Face check">
          <div className="w-full max-w-sm rounded-xl bg-surface p-4 shadow-xl">
            <FaceCamera
              title={camera.kind === "in" ? "Face check to check in" : "Face check to check out"}
              onCancel={() => setCamera(null)}
              onDone={(shots) => { const c = camera; setCamera(null); send(c.kind, c.fix, shots[0]); }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
