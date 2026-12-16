import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { ERP_STATE, erpPublicUrl, issueErpCode } from "@/lib/erp-handoff";

export const dynamic = "force-dynamic";

/**
 * Where sign-in lands when it was started by the ERP. Sign-in is a Server Action, which can't follow a redirect to
 * another site; a page can (the browser does a full navigation), so the code is issued here.
 */
export default async function ErpContinue({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const { state = "" } = await searchParams;
  if (!erpPublicUrl() || !ERP_STATE.test(state)) redirect("/");
  const user = await getSessionUser();
  if (!user) redirect(`/erp/handoff?state=${state}`);
  redirect(await issueErpCode(user, state));
}
