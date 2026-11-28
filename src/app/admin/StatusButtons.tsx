"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const ACTIONS: Record<string, { to: "draft" | "on_sale" | "closed"; label: string }[]> = {
  draft: [{ to: "on_sale", label: "Put on sale" }],
  on_sale: [
    { to: "closed", label: "Close sales" },
    { to: "draft", label: "Back to draft (hide)" },
  ],
  closed: [{ to: "on_sale", label: "Reopen sales" }],
};

export default function StatusButtons({ eventId, status }: { eventId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(to: string, label: string) {
    if (!window.confirm(`${label}?`)) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/events/${eventId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: to }),
    });
    setBusy(false);
    if (res.ok) router.refresh();
    else setError((await res.json().catch(() => ({}))).error ?? "Couldn't change status");
  }

  return (
    <div className="actions">
      {(ACTIONS[status] ?? []).map((a) => (
        <button key={a.to} type="button" className="secondary" disabled={busy} onClick={() => change(a.to, a.label)}>
          {a.label}
        </button>
      ))}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
