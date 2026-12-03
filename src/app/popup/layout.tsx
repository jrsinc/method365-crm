import { requireUser } from "@/lib/auth/dal";
import { PasswordPromptHost } from "@/components/password-prompt";

/** Pages shown inside a pop-up window of the app (e.g. "+ Add product" on a quote line): no menu or top bar. */
export default async function PopupLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <div className="min-h-dvh bg-surface">
      <main className="px-4 py-4">{children}</main>
      <PasswordPromptHost />
    </div>
  );
}
