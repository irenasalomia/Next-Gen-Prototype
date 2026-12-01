"use client";

import { useRef, useState } from "react";
import { useT } from "@/components/LangProvider";

// Profile photo: the browser shrinks it to 512px before upload, then every <img src="/api/me/photo"> refreshes.
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const size = Math.min(512, img.width, img.height);
  const side = Math.min(img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = size; canvas.height = size;
  canvas.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
  return await new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Couldn't read that photo."))), "image/jpeg", 0.85));
}

export default function PhotoUpload({ size = 88, label = "Change profile photo" }: { size?: number; label?: string }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true); setError(null);
    try {
      const form = new FormData();
      form.append("photo", await shrink(file), "photo.jpg");
      const res = await fetch("/api/me/photo", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("Upload failed."));
      const v = Date.now();
      setVersion(v);
      // Refresh every other copy on the page (header avatar).
      document.querySelectorAll<HTMLImageElement>("img[data-me-photo]").forEach((el) => { el.src = `/api/me/photo?v=${v}`; });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 6, alignItems: "flex-start" }}>
      <div className="photo-edit" style={{ width: size, height: size }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img data-me-photo src={`/api/me/photo${version ? `?v=${version}` : ""}`} alt={t("Your profile photo")} width={size} height={size} />
        <button type="button" aria-label={label} disabled={busy} onClick={() => input.current?.click()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
        </button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1}
          onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) upload(f); (e.target as HTMLInputElement).value = ""; }} />
      </div>
      {error && <span className="small error" role="alert">{error}</span>}
    </div>
  );
}
