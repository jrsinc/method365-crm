import "server-only";
import { cookies } from "next/headers";
import { run } from "./db";
import { SESSION_COOKIE, type SessionUser } from "./auth/session";
import { randomToken, sha256 } from "./auth/crypto";
import { audit } from "./audit";

/**
 * ERP sign-in handoff. The ERP sends the browser to /erp/handoff with a random `state`. Once the person is signed in
 * to the CRM, they are sent back to the ERP's fixed address (ERP_PUBLIC_URL, never an address from the request) with
 * a one-time code. The code is stored only as a hash, works once and expires after 60 seconds. The ERP checks the
 * state, uses the code up and sets its own cookie on its own host: no cookie is shared across *.method365sign.com.
 */
export const ERP_STATE = /^[\w-]{20,128}$/;
export const erpPublicUrl = () => process.env.ERP_PUBLIC_URL?.replace(/\/+$/, "") || null;

/** Remember the handoff across the sign-in page (allowed in afterLogin()). */
export async function rememberErpHandoff(state: string) {
  (await cookies()).set("m365_after_login", `/erp/continue?state=${state}`, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: 900,
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
  });
}

/** Issues a one-time code for the signed-in user and returns the ERP callback URL to send the browser to. */
export async function issueErpCode(user: SessionUser, state: string): Promise<string> {
  const erp = erpPublicUrl();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!erp || !token) throw new Error("ERP handoff is not available.");
  const code = randomToken();
  run("DELETE FROM erp_handoff_codes WHERE expires_at <= datetime('now', '-1 day')");
  run(
    "INSERT INTO erp_handoff_codes(code_hash, user_id, crm_session_hash, state, expires_at) VALUES (?,?,?,?, datetime('now', '+60 seconds'))",
    sha256(code), user.id, sha256(token), state,
  );
  await audit(user, "erp.handoff", "users", user.id, null);
  return `${erp}/auth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`;
}
