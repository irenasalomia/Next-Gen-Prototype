"use client";

import { useState } from "react";
import { useT } from "@/components/LangProvider";

export default function RateStars({ eventId, stars }: { eventId: string; stars: number | null }) {
  const { t } = useT();
  const [value, setValue] = useState(stars ?? 0);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function rate(v: number) {
    const prev = value;
    setValue(v); setError(null); setSaved(false);
    const res = await fetch(`/api/events/${eventId}/rating`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stars: v }) });
    if (!res.ok) { setValue(prev); setError((await res.json().catch(() => ({}))).error ?? t("Couldn't save your rating.")); }
    else setSaved(true);
  }

  return (
    <div className="stack" style={{ gap: 6 }}>
      <div role="radiogroup" aria-label={t("Your rating")} className="stars">
        {[1, 2, 3, 4, 5].map((v) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} aria-label={`${v} out of 5`} onClick={() => rate(v)} className={v <= value ? "on" : ""}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill={v <= value ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />
            </svg>
          </button>
        ))}
      </div>
      <span className="small muted" aria-live="polite">{error ? <span className="error">{error}</span> : saved ? t("Thanks, saved.") : ""}</span>
    </div>
  );
}
