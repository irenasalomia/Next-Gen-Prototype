"use client";

import { useEffect, useState } from "react";

/** "Your turn: 9:41 left" while a queued fan chooses tickets. */
export default function TurnTimer({ until }: { until: string }) {
  const end = Date.parse(until);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.floor((end - now) / 1000));
  return (
    <p className="notice" role="timer" style={{ margin: "0 0 12px" }}>
      <strong>It&apos;s your turn.</strong> {left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left to choose.` : "Your turn has ended."}
    </p>
  );
}
