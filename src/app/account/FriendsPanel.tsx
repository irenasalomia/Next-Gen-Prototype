"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/LangProvider";

type Person = { id: string; name: string; email: string };
type FriendRow = Person & { going: string[] };

export default function FriendsPanel({ friends, incoming, outgoing, invites }: { friends: FriendRow[]; incoming: Person[]; outgoing: Person[]; invites: string[] }) {
  const { t } = useT();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function call(method: string, body: unknown) {
    const res = await fetch("/api/friends", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const { ok, data } = await call("POST", { email });
    setMsg({ ok, text: t(data.message ?? data.error ?? "Something went wrong.") });
    if (ok) { setEmail(""); router.refresh(); }
    setBusy(false);
  }

  async function act(userId: string, action: "accept" | "remove") {
    await call("PATCH", { userId, action });
    router.refresh();
  }

  return (
    <div className="stack" style={{ gap: 28 }}>
      <form onSubmit={add} className="card stack" style={{ maxWidth: 560 }}>
        <label htmlFor="friend-email" style={{ fontWeight: 700 }}>{t("Add a friend")}</label>
        <span className="small muted" style={{ marginTop: -8 }}>{t("Friends see which events you have tickets for, and you see theirs.")}</span>
        <div className="row" style={{ flexWrap: "nowrap", gap: 8 }}>
          <input id="friend-email" type="email" required className="input" placeholder={t("friend@email.com")} value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit" className="btn" disabled={busy}>{busy ? t("Sending…") : t("Add")}</button>
        </div>
        {msg && <p className={msg.ok ? "small lime" : "small error"} role="status" style={{ margin: 0 }}>{msg.text}</p>}
      </form>

      {incoming.length > 0 && (
        <section className="stack">
          <h2 style={{ margin: 0, fontSize: 20 }}>{t("Friend requests")}</h2>
          {incoming.map((p) => (
            <div key={p.id} className="card fav-row">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="friend-photo" src={`/api/users/${p.id}/photo`} alt="" width={48} height={48} />
              <span className="stack" style={{ gap: 0, flex: "1 1 200px" }}><strong>{p.name}</strong><span className="small muted">{p.email}</span></span>
              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="btn small" onClick={() => act(p.id, "accept")}>{t("Accept")}</button>
                <button type="button" className="btn small ghost" onClick={() => act(p.id, "remove")}>{t("Decline")}</button>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="stack">
        <h2 style={{ margin: 0, fontSize: 20 }}>{t("Your friends")}</h2>
        {friends.length === 0 && <p className="muted" style={{ margin: 0 }}>{t("No friends yet. Add someone by email above.")}</p>}
        {friends.map((f) => (
          <div key={f.id} className="card fav-row">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="friend-photo" src={`/api/users/${f.id}/photo`} alt="" width={48} height={48} />
            <span className="stack" style={{ gap: 2, flex: "1 1 220px" }}>
              <strong>{f.name}</strong>
              <span className="small muted">{f.going.length ? `Going to ${f.going.join(", ")}` : t("No upcoming events yet")}</span>
            </span>
            <button type="button" className="btn small ghost" onClick={() => { if (confirm(`Remove ${f.name} from your friends?`)) act(f.id, "remove"); }}>{t("Remove")}</button>
          </div>
        ))}
      </section>

      {(outgoing.length > 0 || invites.length > 0) && (
        <section className="stack">
          <h2 style={{ margin: 0, fontSize: 20 }}>{t("Waiting for an answer")}</h2>
          {outgoing.map((p) => (
            <div key={p.id} className="row card" style={{ padding: "12px 18px" }}>
              <span>{p.name} <span className="small muted">· {p.email}</span></span>
              <button type="button" className="btn small ghost" onClick={() => act(p.id, "remove")}>{t("Cancel")}</button>
            </div>
          ))}
          {invites.map((m) => (
            <div key={m} className="row card" style={{ padding: "12px 18px" }}>
              <span>{m} <span className="small muted">{t("· invited to join EPS")}</span></span>
              <button type="button" className="btn small ghost" onClick={async () => { await call("DELETE", { email: m }); router.refresh(); }}>{t("Cancel")}</button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
