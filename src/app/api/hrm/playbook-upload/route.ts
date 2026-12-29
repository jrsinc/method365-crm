import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/dal";
import { appendPiece } from "@/lib/playbook-files";
import { CHUNK_BYTES } from "@/lib/playbook-types";
import { canManagePlaybooks } from "@/lib/playbooks";

/** One piece of a training file (Super Admin only). The form then saves it with its title (see actions/playbooks). */
export async function POST(req: NextRequest) {
  const no = (error: string, status = 400) => NextResponse.json({ error }, { status });
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return no("Forbidden", 403);
  const user = await currentUser();
  if (!user) return no("You've been signed out. Sign in and try again.", 401);
  if (!canManagePlaybooks(user)) return no("Only a Super Admin can add training files.", 403);
  if (Number(req.headers.get("content-length") ?? 0) > CHUNK_BYTES) return no("That piece is too big.", 413);
  const q = req.nextUrl.searchParams;
  const bytes = Buffer.from(await req.arrayBuffer());
  if (!bytes.length || bytes.length > CHUNK_BYTES) return no("The upload was interrupted. Try again.");
  try {
    const { error } = appendPiece(user.id, q.get("id") ?? "", Number(q.get("offset") ?? NaN), bytes, Number(q.get("total") ?? NaN), q.get("name") ?? "");
    return error ? no(error) : NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[playbooks] upload failed:", e);
    return no("The server couldn't save the file.", 500);
  }
}
