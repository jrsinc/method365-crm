"use client";

/**
 * Shown when a page or a form submit fails in the browser. The common case is an upload that the
 * website's firewall (Cloudflare) blocked before it reached the CRM: the browser then gets a
 * firewall page instead of the CRM's answer and can't continue.
 */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const network = /fetch|network|unexpected|response|json|token/i.test(error?.message ?? "");
  return (
    <main className="grid min-h-[60dvh] place-items-center px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">That didn&apos;t go through</h1>
        <p className="mt-2 text-sm text-ink-2">
          {network
            ? "The website's firewall may have blocked what you sent, which happens with some uploaded files. Try again, or save the file as a new PDF or a photo (JPG) and upload that."
            : "Something went wrong on this page. Try again, or go back."}
        </p>
        <p className="mt-1 text-xs text-ink-3">If it keeps happening, tell your administrator{error?.digest ? ` (code ${error.digest})` : ""}.</p>
        <div className="mt-4 flex justify-center gap-2">
          <button type="button" onClick={() => { reset(); location.reload(); }} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white">Try again</button>
          <button type="button" onClick={() => history.back()} className="rounded-md border border-line px-3 py-1.5 text-sm font-medium">Back</button>
        </div>
      </div>
    </main>
  );
}
