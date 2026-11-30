"use client";

import { useEffect, useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");

/** Live "on sale in" clock. When it reaches zero the page reloads and the event is on sale. */
export default function Countdown({ to, big }: { to: string; big?: boolean }) {
  const target = Date.parse(to);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= target) { clearInterval(t); setTimeout(() => window.location.reload(), 800); }
    }, 1000);
    return () => clearInterval(t);
  }, [target]);

  const left = Math.max(0, Math.floor((target - (now ?? target)) / 1000));
  const days = Math.floor(left / 86400);
  const clock = `${days > 0 ? `${days}d ` : ""}${pad(Math.floor(left / 3600) % 24)}:${pad(Math.floor(left / 60) % 60)}:${pad(left % 60)}`;
  const when = new Date(target).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" });
  return (
    <span className={`countdown-box${big ? " big" : ""}`} role="timer" aria-label={`On sale ${when}`}>
      <span className="small">ON SALE IN</span>
      <span className="clock" aria-hidden="true">{now === null ? "--:--:--" : left === 0 ? "NOW" : clock}</span>
      <span className="small">{when}</span>
    </span>
  );
}
