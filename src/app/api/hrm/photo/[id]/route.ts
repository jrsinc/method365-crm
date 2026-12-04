import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth/dal";
import { get } from "@/lib/db";
import { getRecord } from "@/lib/records";
import { RESOURCES } from "@/lib/resources";

/** A check-in / check-out snapshot. Only people who can see that attendance entry (the employee, their managers, HR). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { id } = await ctx.params;
  const photo = get<{ attendance_id: string; data: Uint8Array }>("SELECT attendance_id, data FROM hr_photos WHERE id = ?", id);
  if (!photo || !getRecord(RESOURCES.attendance, user, photo.attendance_id)) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
