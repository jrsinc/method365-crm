"use client";
import { useRef, useState } from "react";

/**
 * File picker for HR uploads: photos are shrunk in the browser to a JPEG of at most 1600 px before upload;
 * PDFs go as they are. JPG, PNG, WebP and PDF only, up to 10 MB.
 */
export function FileInput({ name, accept = "image/jpeg,image/png,image/webp,application/pdf", required, capture, id }: {
  name: string; accept?: string; required?: boolean; capture?: boolean; id?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  const onChange = async () => {
    const input = ref.current!;
    const f = input.files?.[0];
    setErr(false);
    if (!f) { setMsg(null); return; }
    if (f.size > 10 * 1024 * 1024 && !f.type.startsWith("image/")) { input.value = ""; setErr(true); setMsg("That file is over 10 MB."); return; }
    if (!f.type.startsWith("image/")) { setMsg(`${f.name} (${Math.round(f.size / 1024)} KB)`); return; }
    try {
      const bmp = await createImageBitmap(f);
      const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.82));
      if (!blob) throw new Error("resize");
      const out = new File([blob], f.name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" });
      const dt = new DataTransfer();
      dt.items.add(out);
      input.files = dt.files;
      setMsg(`${out.name}: ${c.width}×${c.height}, ${Math.round(out.size / 1024)} KB`);
    } catch {
      setMsg(`${f.name} (${Math.round(f.size / 1024)} KB)`);
    }
  };
  return (
    <div>
      <input ref={ref} id={id} type="file" name={name} accept={accept} required={required} {...(capture ? { capture: "environment" } : {})} onChange={onChange}
        className="block w-full text-sm text-ink-2 file:mr-3 file:rounded-md file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-ink hover:file:bg-surface-2" />
      {msg && <p className={err ? "mt-1 text-xs text-danger" : "mt-1 text-xs text-ink-3"}>{msg}</p>}
    </div>
  );
}
