import { get } from "@/lib/db";
import { uploadPayslipPdf } from "@/lib/actions/hrm2";
import { Button, Card } from "../ui";
import { FileInput } from "./file-input";

/** Payslip record page: the payslip PDF (download), and for the manager / HR an upload form. */
export function PayslipFile({ id, fileId, editable }: { id: string; fileId: string | null; editable: boolean }) {
  const f = fileId ? get<{ name: string; size: number }>("SELECT name, size FROM hr_files WHERE id = ?", fileId) : null;
  return (
    <Card title="Payslip PDF">
      {f ? (
        <p className="text-sm">
          <a href={`/api/hrm/file/${fileId}`} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">{f.name}</a>
          <span className="ml-2 text-ink-3">{Math.round(f.size / 1024)} KB</span>
          <a href={`/api/hrm/file/${fileId}?download=1`} className="ml-3 text-accent hover:underline">Download</a>
        </p>
      ) : <p className="text-sm text-ink-2">No PDF attached.</p>}
      {editable && (
        <form action={uploadPayslipPdf.bind(null, id)} className="mt-3 flex flex-wrap items-end gap-3">
          <FileInput name="file" accept="application/pdf" required />
          <Button type="submit">{f ? "Replace PDF" : "Attach PDF"}</Button>
        </form>
      )}
    </Card>
  );
}
