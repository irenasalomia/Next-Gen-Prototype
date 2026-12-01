"use client";

import { useState } from "react";
import { useT } from "@/components/LangProvider";

export default function AddFriendForm() {
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const res = await fetch("/api/friends", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    const data = await res.json().catch(() => ({}));
    setMsg({ ok: res.ok, text: t(data.message ?? data.error ?? t("Something went wrong.")) });
    if (res.ok) setEmail("");
    setBusy(false);
  }
  return (
    <form onSubmit={add} className="stack" style={{ gap: 8 }}>
      <label htmlFor="side-friend" className="sr-only">{t("Friend's email")}</label>
      <div className="row" style={{ flexWrap: "nowrap", gap: 8 }}>
        <input id="side-friend" type="email" required className="input" placeholder={t("Friend's email")} value={email} onChange={(e) => setEmail(e.target.value)} style={{ minHeight: 44 }} />
        <button type="submit" className="btn small" disabled={busy}>{t("Add")}</button>
      </div>
      {msg && <span className={`small ${msg.ok ? "lime" : "error"}`} role="status">{msg.text}</span>}
    </form>
  );
}
