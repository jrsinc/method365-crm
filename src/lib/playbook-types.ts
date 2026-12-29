/** Training file types (safe to import in the browser). Uploads go up in pieces, so size isn't limited by the web server. */
export type PlaybookKind = "html" | "pdf" | "slides" | "doc" | "sheet" | "video" | "audio" | "image";
export const CHUNK_BYTES = 4 * 1024 * 1024;
const MB = 1024 * 1024;

export const KIND_LABEL: Record<PlaybookKind, string> = {
  html: "Web page", pdf: "PDF", slides: "Presentation", doc: "Document", sheet: "Spreadsheet", video: "Video", audio: "Audio", image: "Picture",
};
export const KIND_MAX: Record<PlaybookKind, number> = {
  html: 5 * MB, pdf: 100 * MB, slides: 200 * MB, doc: 100 * MB, sheet: 50 * MB, video: 1024 * MB, audio: 200 * MB, image: 25 * MB,
};

/** What each extension is, the type it's served as, and how the file must begin ("sig"). */
export const EXT: Record<string, { kind: PlaybookKind; mime: string; sig: "html" | "pdf" | "zip" | "ole" | "ftyp" | "webm" | "mp3" | "wav" | "png" | "jpg" | "gif" | "webp" }> = {
  html: { kind: "html", mime: "text/html", sig: "html" }, htm: { kind: "html", mime: "text/html", sig: "html" },
  pdf: { kind: "pdf", mime: "application/pdf", sig: "pdf" },
  pptx: { kind: "slides", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", sig: "zip" },
  ppsx: { kind: "slides", mime: "application/vnd.openxmlformats-officedocument.presentationml.slideshow", sig: "zip" },
  ppt: { kind: "slides", mime: "application/vnd.ms-powerpoint", sig: "ole" },
  docx: { kind: "doc", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", sig: "zip" },
  doc: { kind: "doc", mime: "application/msword", sig: "ole" },
  xlsx: { kind: "sheet", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", sig: "zip" },
  xls: { kind: "sheet", mime: "application/vnd.ms-excel", sig: "ole" },
  mp4: { kind: "video", mime: "video/mp4", sig: "ftyp" }, m4v: { kind: "video", mime: "video/mp4", sig: "ftyp" },
  // Browsers play most .mov files when they're told it's mp4.
  mov: { kind: "video", mime: "video/mp4", sig: "ftyp" }, webm: { kind: "video", mime: "video/webm", sig: "webm" },
  mp3: { kind: "audio", mime: "audio/mpeg", sig: "mp3" }, m4a: { kind: "audio", mime: "audio/mp4", sig: "ftyp" }, wav: { kind: "audio", mime: "audio/wav", sig: "wav" },
  png: { kind: "image", mime: "image/png", sig: "png" }, jpg: { kind: "image", mime: "image/jpeg", sig: "jpg" }, jpeg: { kind: "image", mime: "image/jpeg", sig: "jpg" },
  gif: { kind: "image", mime: "image/gif", sig: "gif" }, webp: { kind: "image", mime: "image/webp", sig: "webp" },
};
export const ACCEPT = Object.keys(EXT).map((e) => `.${e}`).join(",");
export const extOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";
export const sizeText = (n: number) => (n >= MB ? `${(n / MB).toFixed(n >= 10 * MB ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Why this file can't be added, or null. */
export function fileProblem(name: string, size: number): string | null {
  const t = EXT[extOf(name)];
  if (!t) return "That file type can't be added. Use PowerPoint, PDF, Word, Excel, video (MP4, WebM, MOV), audio (MP3, M4A, WAV), a picture or an HTML page.";
  if (!size) return "That file is empty.";
  if (size > KIND_MAX[t.kind]) return `That file is too big: the limit for this type is ${sizeText(KIND_MAX[t.kind])}.`;
  return null;
}
