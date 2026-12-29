"use client";
import { useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { ACCEPT, CHUNK_BYTES, fileProblem, sizeText } from "@/lib/playbook-types";
import { Button, Notice } from "../ui";

/** Sends the chosen file in pieces with a progress bar, then saves the form. Each piece is tried three times, so a short network drop doesn't lose a long video. */
export function PlaybookForm({ action, required, button, fileLabel, fileHelp, before, after }: {
  action: (fd: FormData) => Promise<void>; required?: boolean; button: string; fileLabel: string; fileHelp: string; before: ReactNode; after: ReactNode;
}) {
  const [sent, setSent] = useState<{ done: number; total: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const stop = useRef<AbortController | null>(null);

  const piece = async (url: string, body: Blob, signal: AbortSignal) => {
    for (let n = 1; ; n++) {
      try {
        const r = await fetch(url, { method: "POST", body, signal, headers: { "Content-Type": "application/octet-stream" } });
        if (r.ok && !r.redirected) return;
        const m = await r.json().catch(() => null) as { error?: string } | null;
        if (r.status < 500 || n === 3) throw new Error(m?.error ?? (r.redirected ? "You've been signed out. Sign in and try again." : `The upload was refused (${r.status}).`), { cause: "final" });
      } catch (e) {
        if (signal.aborted || (e instanceof Error && e.cause === "final")) throw e;
        if (n === 3) throw new Error("The connection was lost. Check your internet and try again.");
      }
      await new Promise((ok) => setTimeout(ok, n * 1500));
    }
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sent || pending) return;
    setErr(null);
    const fd = new FormData(e.currentTarget);
    const file = fd.get("file");
    fd.delete("file");
    if (file instanceof File && file.name) {
      const problem = fileProblem(file.name, file.size);
      if (problem) { setErr(problem); return; }
      const id = crypto.randomUUID(), c = new AbortController();
      stop.current = c;
      setSent({ done: 0, total: file.size });
      try {
        for (let at = 0; at < file.size; at += CHUNK_BYTES) {
          const part = file.slice(at, at + CHUNK_BYTES);
          await piece(`/api/hrm/playbook-upload?${new URLSearchParams({ id, offset: String(at), total: String(file.size), name: file.name })}`, part, c.signal);
          setSent({ done: at + part.size, total: file.size });
        }
      } catch (x) {
        setErr(c.signal.aborted ? "Upload cancelled." : x instanceof Error ? x.message : "The upload failed. Try again.");
        setSent(null);
        return;
      }
      fd.set("upload_id", id); fd.set("upload_name", file.name); fd.set("upload_size", String(file.size));
    }
    start(async () => { await action(fd); setSent(null); });
  };

  const pct = sent ? Math.floor((sent.done / sent.total) * 100) : 0;
  const busy = !!sent || pending;
  return (
    <form onSubmit={submit} className="grid gap-3 md:grid-cols-2">
      {before}
      <div><label htmlFor="file" className="mb-1 block text-sm font-medium">{fileLabel}{required && <span className="text-danger"> *</span>}</label>
        <input id="file" name="file" type="file" accept={ACCEPT} required={required} disabled={busy} className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-line file:bg-surface-2 file:px-3 file:py-1.5 file:text-sm" />
        <p className="mt-1 text-xs text-ink-3">{fileHelp}</p></div>
      {after}
      {err && <div className="md:col-span-2"><Notice tone="red">{err}</Notice></div>}
      {sent && (
        <div className="md:col-span-2" role="status">
          <div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-accent transition-[width]" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-xs text-ink-2">{pct < 100 ? `Uploading ${sizeText(sent.done)} of ${sizeText(sent.total)} (${pct}%). Keep this page open.` : "Uploaded. Saving…"}</p>
        </div>
      )}
      <div className="flex gap-2 md:col-span-2"><Button variant="primary" type="submit" disabled={busy}>{sent && pct < 100 ? "Uploading…" : button}</Button>
        {sent && pct < 100 && <Button type="button" onClick={() => stop.current?.abort()}>Cancel</Button>}</div>
    </form>
  );
}
