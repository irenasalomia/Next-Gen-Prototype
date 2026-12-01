"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useT } from "@/components/LangProvider";

// Like and "tell me when it's on sale". Signed-out fans are sent to sign in and brought back.
function useToggle(url: string, initial: boolean) {
  const pathname = usePathname();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  async function toggle(): Promise<{ likes?: number } | null> {
    if (busy) return null;
    setBusy(true);
    const next = !on;
    setOn(next);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on: next }) });
      if (res.status === 401) { window.location.href = `/login?next=${encodeURIComponent(pathname)}`; return null; }
      if (!res.ok) { setOn(!next); return null; }
      return await res.json().catch(() => ({}));
    } catch {
      setOn(!next);
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { on, toggle };
}

export function LikeButton({ eventId, liked, likes }: { eventId: string; liked: boolean; likes: number }) {
  const { on, toggle } = useToggle(`/api/events/${eventId}/like`, liked);
  const [count, setCount] = useState(likes);
  return (
    <button type="button" className={`icon-btn${on ? " on" : ""}`} aria-pressed={on} aria-label={on ? "Unlike" : "Like"}
      onClick={async () => { const r = await toggle(); if (r?.likes !== undefined) setCount(r.likes); }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
      </svg>
      {count > 0 && <span>{count.toLocaleString("en-GB")}</span>}
    </button>
  );
}

export function AlertButton({ eventId, alerted, block, compact }: { eventId: string; alerted: boolean; block?: boolean; compact?: boolean }) {
  const { on, toggle } = useToggle(`/api/events/${eventId}/alert`, alerted);
  const { t } = useT();
  return (
    <button type="button" className={`btn ${on ? "ghost" : ""} ${block ? "block" : ""}`} aria-pressed={on} onClick={() => toggle()}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
        <path d={on ? "M5 12l5 5 9-10" : "M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4"} />
      </svg>
      {compact ? (on ? t("We'll remind you") : t("Remind me")) : on ? t("We'll tell you when it's on sale") : t("Notify me when tickets go on sale")}
    </button>
  );
}

export function ShareButton({ name }: { name: string }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = window.location.origin + window.location.pathname;
    try {
      if (navigator.share) await navigator.share({ title: name, url });
      else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    } catch { /* closed the share sheet */ }
  }
  return (
    <button type="button" className="icon-btn" aria-label={copied ? t("Link copied") : "Share"} onClick={share}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 12v7h16v-7M12 3v12M7 8l5-5 5 5" /></svg>
      {copied && <span>{t("Copied")}</span>}
    </button>
  );
}
