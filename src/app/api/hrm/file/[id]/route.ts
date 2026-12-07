import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { get } from "@/lib/db";
import { canOpenFile } from "@/lib/hr-files";

/** An HR file (document, receipt, payslip PDF). Permission-checked and recorded in the audit trail. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { id } = await ctx.params;
  if (!canOpenFile(user, id)) {
    await audit(user, "file.view.denied", "hr-file", id);
    return new NextResponse(null, { status: 404 });
  }
  const f = get<{ name: string; mime: string; data: Uint8Array; kind: string; owner_id: string | null }>("SELECT name, mime, data, kind, owner_id FROM hr_files WHERE id = ?", id)!;
  const download = req.nextUrl.searchParams.get("download") === "1";
  await audit(user, download ? "file.download" : "file.view", "hr-file", id, { kind: f.kind, name: f.name, employee: f.owner_id });
  return new NextResponse(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mime,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${f.name.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...(f.mime.startsWith("image/") ? { "Content-Security-Policy": "default-src 'none'" } : {}),
    },
  });
}
