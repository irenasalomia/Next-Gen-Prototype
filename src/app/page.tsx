import Link from "next/link";
import { listEvents } from "@/lib/inventory";
import { money } from "@/lib/money";
import { dayMonth, eventDate } from "@/lib/dates";
import SiteHeader, { SiteFooter, Sunset } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";

const CATEGORIES = [
  ["", "All"], ["festival", "Festivals"], ["concert", "Concerts"], ["comedy", "Comedy"], ["family", "Family"],
] as const;

export default async function Discover({ searchParams }: { searchParams: Promise<{ q?: string; cat?: string }> }) {
  const { q = "", cat = "" } = await searchParams;
  const category = CATEGORIES.some(([id]) => id === cat) ? cat : "";
  const query = q.trim().slice(0, 80);
  const events = await listEvents({ q: query || undefined, category: category || undefined });
  const filtering = !!(query || category);
  const featured = !filtering ? events[0] : undefined;
  const rest = featured ? events.slice(1) : events;
  const link = (c: string) => `/?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(c ? { cat: c } : {}) })}`;

  return (
    <>
      <SiteHeader current="events" />
      <main className="wrap page">
        <h1 className="display" style={{ fontSize: "clamp(48px, 7vw, 96px)", maxWidth: 900 }}>What are you doing this summer?</h1>

        <form role="search" action="/" className="row" style={{ justifyContent: "flex-start", marginTop: 20 }}>
          {category && <input type="hidden" name="cat" value={category} />}
          <label htmlFor="q" className="sr-only">Search events</label>
          <input id="q" name="q" type="search" defaultValue={query} placeholder="Artists, events, places" className="input" style={{ maxWidth: 520, borderRadius: 999, minHeight: 54 }} />
          <button type="submit" className="btn">Search</button>
        </form>
        <nav aria-label="Categories" className="row" style={{ justifyContent: "flex-start", gap: 8, marginTop: 14 }}>
          {CATEGORIES.map(([id, label]) => (
            <Link key={id} href={link(id)} className="chip" aria-current={category === id ? "true" : undefined}>{label}</Link>
          ))}
        </nav>

        {featured && (
          <Link href={`/events/${featured.id}`} className="event-card" style={{ marginTop: 28, flexDirection: "row", flexWrap: "wrap" }}>
            <div
              className={`hero ${featured.coverId ? "hero-photo" : ""}`}
              style={{ flex: "999 1 520px", minHeight: 320, ...(featured.coverId ? { backgroundImage: `url(/api/photos/${featured.coverId})` } : {}) }}
            >
              {!featured.coverId && <Sunset />}
              <span className="badge" style={{ position: "absolute", left: 20, top: 20 }}>FEATURED</span>
            </div>
            <div style={{ flex: "1 1 320px", padding: 28, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 20 }}>
              <div className="stack" style={{ gap: 8 }}>
                <span className="small muted" style={{ fontWeight: 700, letterSpacing: "0.06em" }}>{featured.category.toUpperCase()}</span>
                <strong className="display" style={{ fontSize: 40 }}>{featured.name}</strong>
                <span className="soft">{eventDate(featured.startsAt)} · {featured.venue}{featured.city ? `, ${featured.city}` : ""}</span>
              </div>
              <div className="row">
                <strong style={{ fontSize: 18 }}>{featured.fromCents === null ? "Sold out" : featured.fromCents === 0 ? "Free" : `from ${money(featured.fromCents, featured.currency)}`}</strong>
                <span className="btn">Get tickets</span>
              </div>
            </div>
          </Link>
        )}

        <h2 className="display">{filtering ? `${events.length} found` : "Coming up"}</h2>
        {events.length === 0 && <p className="muted">No events match yet. Try another search.</p>}
        <div className="grid-cards">
          {rest.map((e) => {
            const { day, month } = dayMonth(e.startsAt);
            return (
              <Link key={e.id} href={`/events/${e.id}`} className="event-card">
                <div
                  className={`tile ${e.coverId ? "photo" : `cat-${e.category}`}`}
                  style={e.coverId ? { backgroundImage: `url(/api/photos/${e.coverId})` } : undefined}
                >
                  <span className="day">{day}</span>
                  <span className="mon" style={{ fontWeight: 800, letterSpacing: "0.08em", fontSize: 14 }}>{month}</span>
                </div>
                <div style={{ padding: 16 }} className="stack">
                  <span className="small muted" style={{ fontWeight: 700, letterSpacing: "0.06em" }}>{e.category.toUpperCase()}</span>
                  <strong style={{ fontSize: 18, lineHeight: 1.25 }}>{e.name}</strong>
                  <span className="small muted">
                    {e.city || e.venue} · {e.fromCents === null ? "sold out" : e.fromCents === 0 ? "free" : `from ${money(e.fromCents, e.currency)}`}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>

        <div className="card dashed row" style={{ marginTop: 48, padding: 28 }}>
          <div className="stack" style={{ gap: 6, maxWidth: 640 }}>
            <strong className="display" style={{ fontSize: 30 }}>Selling tickets?</strong>
            <span className="soft">Any organiser can create an event in minutes, choose their rules and watch every sale live.</span>
          </div>
          <Link href="/login?role=organiser&next=/org/events/new" className="btn ghost">List your event</Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
