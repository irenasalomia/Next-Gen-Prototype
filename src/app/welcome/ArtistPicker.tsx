"use client";

import { useMemo, useState } from "react";
import type { Artist } from "@/lib/fan";
import Avatar from "@/components/Avatar";
import { useT } from "@/components/LangProvider";

type Festival = { id: string; name: string; on: boolean };

export default function ArtistPicker({ artists, festivals, next, editing }: { artists: Artist[]; festivals: Festival[]; next: string; editing: boolean }) {
  const { t } = useT();
  const [picked, setPicked] = useState<Set<string>>(() => new Set(artists.filter((a) => a.followed).map((a) => a.id)));
  const [fests, setFests] = useState<Set<string>>(() => new Set(festivals.filter((f) => f.on).map((f) => f.id)));
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shown = useMemo(() => artists.filter((a) => !q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase())), [artists, q]);
  const groups: [string, Artist[]][] = [
    [t("From Romania"), shown.filter((a) => a.origin === "ro")],
    [t("Played Beach, Please! and NIBIRU"), shown.filter((a) => a.origin === "intl")],
  ];
  const toggle = (set: Set<string>, id: string) => { const s = new Set(set); if (s.has(id)) s.delete(id); else s.add(id); return s; };
  const ready = picked.size >= 3 || editing;

  async function save(skip = false) {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/me/artists", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(skip ? { artistIds: [], series: [] } : { artistIds: [...picked], series: [...fests] }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? t("Couldn't save. Please try again."));
      window.location.href = next;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 24, paddingBottom: 96 }}>
      <div>
        <label htmlFor="aq" className="sr-only">{t("Search artists")}</label>
        <input id="aq" type="search" className="input" placeholder={t("Search artists")} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 420 }} />
      </div>

      {groups.map(([title, list]) => list.length > 0 && (
        <section key={title} aria-label={title} className="stack">
          <h2 className="small muted" style={{ margin: 0, fontWeight: 800, letterSpacing: "0.06em" }}>{title.toUpperCase()}</h2>
          <div className="artist-grid">
            {list.map((a) => {
              const on = picked.has(a.id);
              return (
                <button key={a.id} type="button" className="artist" aria-pressed={on} onClick={() => setPicked((s) => toggle(s, a.id))}>
                  <span className="artist-photo">
                    <Avatar name={a.name} src={a.photoUrl} size={88} ring={on} />
                    {on && (
                      <span className="tick" aria-hidden="true">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5"><path d="M5 12l5 5 9-10" /></svg>
                      </span>
                    )}
                  </span>
                  <strong>{a.name}</strong>
                  <span className="small muted">{a.knownFor || a.genre}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}

      <section aria-label={t("Festivals")} className="stack">
        <h2 className="small muted" style={{ margin: 0, fontWeight: 800, letterSpacing: "0.06em" }}>{t("ALSO FOLLOW")}</h2>
        <div className="row" style={{ justifyContent: "flex-start" }}>
          {festivals.map((f) => (
            <button key={f.id} type="button" className="chip" aria-pressed={fests.has(f.id)} onClick={() => setFests((s) => toggle(s, f.id))} style={{ minHeight: 48, padding: "0 22px" }}>{f.name}</button>
          ))}
        </div>
      </section>

      <div className="sticky-bar">
        <div className="wrap row" style={{ maxWidth: 960 }}>
          <span className="soft"><strong style={{ color: "var(--text)" }}>{picked.size}</strong> selected</span>
          <div className="row" style={{ gap: 8 }}>
            {!editing && <button type="button" className="btn small ghost" disabled={busy} onClick={() => save(true)}>{t("Skip")}</button>}
            <button type="button" className="btn" disabled={busy || !ready} onClick={() => save()}>
              {busy ? t("Saving…") : editing ? t("Save") : ready ? t("Continue") : t("Pick {n} more", { n: 3 - picked.size })}
            </button>
          </div>
        </div>
        {error && <p className="error wrap" role="alert" style={{ margin: "8px auto 0", maxWidth: 960 }}>{error}</p>}
      </div>
    </div>
  );
}
