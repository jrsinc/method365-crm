import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { PORTAL_COOKIE, PORTAL_HOME, readPortal } from "@/lib/portal";

/** Opens the portal used last (CRM or HRM). */
export default async function Home() {
  redirect(PORTAL_HOME[readPortal((await cookies()).get(PORTAL_COOKIE)?.value)]);
}
