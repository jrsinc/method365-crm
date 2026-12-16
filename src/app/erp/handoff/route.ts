import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { ERP_STATE, erpPublicUrl, issueErpCode, rememberErpHandoff } from "@/lib/erp-handoff";

/** Entry point from the ERP (a normal browser navigation). See src/lib/erp-handoff.ts. */
export async function GET(req: NextRequest) {
  if (!erpPublicUrl()) return new NextResponse("The ERP is not set up on this server (ERP_PUBLIC_URL).", { status: 404 });
  const state = req.nextUrl.searchParams.get("state") ?? "";
  if (!ERP_STATE.test(state)) return new NextResponse("Invalid sign-in request.", { status: 400 });

  const user = await getSessionUser();
  if (!user || user.must_change_password) {
    await rememberErpHandoff(state);
    // Behind the tunnel the request host is localhost: use APP_URL when set (same as the Outlook add-in routes).
    const site = (process.env.APP_URL ?? "").trim().replace(/\/+$/, "") || req.nextUrl.origin;
    return NextResponse.redirect(`${site}${user ? "/" : "/login"}`, 303);
  }
  const res = NextResponse.redirect(await issueErpCode(user, state), 303);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
