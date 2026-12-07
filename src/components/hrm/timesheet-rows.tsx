"use client";
import { useState } from "react";
import { Button, Input } from "../ui";

type Row = { project: string; task: string; hours: string };

/** Project / task / hours rows for a day's timesheet, sent to the server as JSON. */
export function TimesheetRows({ initial }: { initial: { project: string; task: string | null; hours: number }[] }) {
  const [rows, setRows] = useState<Row[]>(initial.length ? initial.map((r) => ({ project: r.project, task: r.task ?? "", hours: String(r.hours) })) : [{ project: "", task: "", hours: "" }]);
  const set = (i: number, k: keyof Row, v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const total = rows.reduce((t, r) => t + (Number(r.hours) || 0), 0);
  return (
    <div className="space-y-2">
      <input type="hidden" name="rows" value={JSON.stringify(rows.map((r) => ({ ...r, hours: Number(r.hours) || 0 })))} />
      <div className="hidden grid-cols-[1fr_2fr_90px_36px] gap-2 px-1 text-xs font-medium text-ink-2 sm:grid"><span>Project</span><span>Task</span><span>Hours</span><span /></div>
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[1fr_90px_36px] gap-2 sm:grid-cols-[1fr_2fr_90px_36px]">
          <Input aria-label={`Row ${i + 1} project`} placeholder="Project" value={r.project} onChange={(e) => set(i, "project", e.target.value)} required={i === 0} />
          <Input aria-label={`Row ${i + 1} task`} placeholder="Task" value={r.task} onChange={(e) => set(i, "task", e.target.value)} className="col-span-3 row-start-2 sm:col-span-1 sm:row-start-auto" />
          <Input aria-label={`Row ${i + 1} hours`} placeholder="Hours" type="number" step="0.25" min="0" max="24" value={r.hours} onChange={(e) => set(i, "hours", e.target.value)} required={i === 0} />
          <button type="button" aria-label={`Remove row ${i + 1}`} disabled={rows.length === 1}
            onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="rounded-md text-ink-3 hover:bg-surface-2 hover:text-danger disabled:opacity-30">×</button>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <Button type="button" size="sm" onClick={() => setRows((rs) => [...rs, { project: rs[rs.length - 1]?.project ?? "", task: "", hours: "" }])}>+ Add row</Button>
        <span className="text-sm font-medium tabular-nums">Total {Math.round(total * 100) / 100} h</span>
      </div>
    </div>
  );
}
