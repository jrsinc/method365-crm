import type { Playbook } from "@/lib/playbooks";
import { pdfView, storedExists } from "@/lib/playbook-files";
import { KIND_LABEL, sizeText } from "@/lib/playbook-types";
import { btnClass, Notice } from "../ui";

const FRAME = "h-[calc(100vh-15rem)] min-h-[480px] w-full rounded-lg border border-line bg-white";

/** The training itself, by type: a web page or PDF in a frame, a player for video and audio, a picture, or a download. */
export function PlaybookView({ book, admin }: { book: Playbook; admin: boolean }) {
  if (book.kind === "html") return <iframe src={`/api/hrm/playbook/${book.id}`} title={book.title} className={FRAME} />;
  if (!storedExists(book.stored)) return <Notice tone="red">This file is missing from the server.{admin ? " Upload it again below." : " Tell your admin."}</Notice>;
  const url = `/api/hrm/playbook/${book.id}/file?v=${book.version}`;
  if (book.kind === "video") return <video key={url} src={url} controls playsInline preload="metadata" className="max-h-[calc(100vh-15rem)] w-full rounded-lg border border-line bg-black">Your browser can&apos;t play this video.</video>;
  if (book.kind === "audio") return <div className="rounded-lg border border-line bg-surface p-6"><audio key={url} src={url} controls preload="metadata" className="w-full" /></div>;
  // eslint-disable-next-line @next/next/no-img-element -- needs the sign-in, so it can't go through the image optimiser
  if (book.kind === "image") return <img src={url} alt={book.title} className="mx-auto max-w-full rounded-lg border border-line" />;
  if (book.kind === "pdf") return <iframe src={url} title={book.title} className={FRAME} />;
  const view = book.kind === "sheet" ? "unavailable" : pdfView(book.stored!);
  if (view === "ready") return <iframe src={`${url}&view=1`} title={book.title} className={FRAME} />;
  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface p-6 text-center">
      <p className="font-medium">{KIND_LABEL[book.kind]}: {book.file_name}</p>
      <p className="text-sm text-ink-2">{view === "working" ? "It's being prepared to show here. Refresh this page in a minute, or download it now." : "Download it and open it on your computer or phone, then come back here and confirm."}</p>
      <a href={`${url}&download=1`} className={btnClass("primary")}>Download ({sizeText(book.size)})</a>
      {admin && book.kind !== "sheet" && (view === "unavailable" || view === "failed") && (
        <p className="text-xs text-ink-3">{view === "failed" ? "This file couldn't be turned into a page view." : "To show slides and Word files right here, LibreOffice must be installed on the server."} Or save the file as PDF and upload that. (Only admins see this.)</p>
      )}
    </div>
  );
}
