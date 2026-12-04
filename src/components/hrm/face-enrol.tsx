"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { enrolFace } from "@/lib/actions/hrm";
import { Button, Notice } from "../ui";
import { FaceCamera } from "./face-camera";

/** Face ID enrolment: five samples a moment apart, compared on the server at every check-in and check-out. */
export function FaceEnrol() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (open) {
    return (
      <div className="max-w-sm">
        <FaceCamera samples={5} title="Enrol your Face ID" onCancel={() => setOpen(false)} onDone={(shots) => {
          setOpen(false);
          start(async () => {
            const r = await enrolFace(shots.map((x) => x.descriptor));
            if (!r.ok) setErr(r.error ?? "Enrolment didn't work. Try again.");
            else { setErr(null); router.refresh(); }
          });
        }} />
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {err && <Notice tone="red">{err}</Notice>}
      <ul className="list-disc space-y-1 pl-5 text-sm text-ink-2">
        <li>Sit in good light, alone, with nothing covering your face (glasses are fine).</li>
        <li>Five samples are taken: move your head a little between them.</li>
        <li>Once enrolled, only your manager or HR can reset it.</li>
      </ul>
      <Button variant="primary" disabled={pending} onClick={() => { setErr(null); setOpen(true); }}>{pending ? "Saving…" : "Enrol my Face ID"}</Button>
    </div>
  );
}
