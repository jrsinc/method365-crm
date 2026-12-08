"use client";
import { useState } from "react";
import { Button, Input, cx, inputClass } from "../ui";

type Row = { project_id: string; task: string; hours: string; receiving: string; outgoing: string };
export type ProjectOption = { id: string; name: string };
export type InitialRow = { project_id: string | null; task: string | null; hours: number; receiving: number | null; outgoing: number | null };

const blank = (project_id = ""): Row => ({ project_id, task: "", hours: "", receiving: "", outgoing: "" });
const num = (v: string) => (v.trim() === "" ? null : Number(v));

/** A day's timesheet as a table: project (from Projects), task, hours, and counts of receiving and outgoing. Sent as JSON. */
export function TimesheetRows({ initial, projects }: { initial: InitialRow[]; projects: ProjectOption[] }) {
  const [rows, setRows] = useState<Row[]>(initial.length
    ? initial.map((r) => ({ project_id: r.project_id ?? "", task: r.task ?? "", hours: String(r.hours), receiving: r.receiving == null ? "" : String(r.receiving), outgoing: r.outgoing == null ? "" : String(r.outgoing) }))
    : [blank()]);
  const set = (i: number, k: keyof Row, v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const sum = (k: "hours" | "receiving" | "outgoing") => Math.round(rows.reduce((t, r) => t + (Number(r[k]) || 0), 0) * 100) / 100;
  const payload = rows.map((r) => ({ project_id: r.project_id, task: r.task, hours: Number(r.hours) || 0, receiving: num(r.receiving), outgoing: num(r.outgoing) }));
  return (
    <div className="space-y-2">
      <input type="hidden" name="rows" value={JSON.stringify(payload)} />
      {!projects.length && <p className="text-sm text-danger">No projects yet. Ask a Super Admin to add one under Projects.</p>}
      <div className="overflow-x-auto rounded-md border border-line">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-surface-2 text-left text-xs text-ink-2">
            <tr>
              <th className="px-2 py-2 font-medium">Project *</th>
              <th className="px-2 py-2 font-medium">Task</th>
              <th className="w-24 px-2 py-2 font-medium">Hours *</th>
              <th className="w-28 px-2 py-2 font-medium">No. of receiving</th>
              <th className="w-28 px-2 py-2 font-medium">No. of outgoing</th>
              <th className="w-10 px-2 py-2"><span className="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-line align-top">
                <td className="px-2 py-1.5">
                  <select aria-label={`Row ${i + 1} project`} value={r.project_id} onChange={(e) => set(i, "project_id", e.target.value)} required={i === 0}
                    className={cx(inputClass, "w-full min-w-40")}>
                    <option value="">Choose a project…</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </td>
                <td className="px-2 py-1.5"><Input aria-label={`Row ${i + 1} task`} placeholder="What you worked on" value={r.task} onChange={(e) => set(i, "task", e.target.value)} className="w-full" /></td>
                <td className="px-2 py-1.5"><Input aria-label={`Row ${i + 1} hours`} type="number" step="0.25" min="0" max="24" value={r.hours} onChange={(e) => set(i, "hours", e.target.value)} required={i === 0} className="w-full" /></td>
                <td className="px-2 py-1.5"><Input aria-label={`Row ${i + 1} number of receiving`} type="number" step="1" min="0" value={r.receiving} onChange={(e) => set(i, "receiving", e.target.value)} className="w-full" /></td>
                <td className="px-2 py-1.5"><Input aria-label={`Row ${i + 1} number of outgoing`} type="number" step="1" min="0" value={r.outgoing} onChange={(e) => set(i, "outgoing", e.target.value)} className="w-full" /></td>
                <td className="px-2 py-1.5 text-center">
                  <button type="button" aria-label={`Remove row ${i + 1}`} disabled={rows.length === 1}
                    onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="h-9 w-8 rounded-md text-ink-3 hover:bg-surface-2 hover:text-danger disabled:opacity-30">×</button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line bg-surface-2 text-sm font-medium tabular-nums">
              <td className="px-2 py-2" colSpan={2}>
                <Button type="button" size="sm" onClick={() => setRows((rs) => [...rs, blank(rs[rs.length - 1]?.project_id ?? "")])}>+ Add row</Button>
              </td>
              <td className="px-2 py-2">{sum("hours")} h</td>
              <td className="px-2 py-2">{sum("receiving")}</td>
              <td className="px-2 py-2">{sum("outgoing")}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
