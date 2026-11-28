import Link from "next/link";
import { listEvents } from "@/lib/inventory";
import { feed, artists as allArtists, history } from "@/lib/fan";
import { money } from "@/lib/money";
import { dayMonth } from "@/lib/dates";
import SiteHeader, { SiteFooter } from "@/components/SiteHeader";
import { currentUser } from "@/lib/auth";
import { coverFor } from "@/lib/photos";
import FeedCard from "@/components/FeedCard";
import Avatar from "@/components/Avatar";
import RateStars from "@/components/RateStars";

export const dynamic = "force-dynamic";

const TABS = [["for-you", "For you"], ["following", "Following"], ["all", "All events"]] as const;
const CATEGORIES = [["", "All"], ["festival", "Festivals"], ["concert", "Concerts"], ["comedy", "Comedy"], ["family", "Family"]] as const;

export default async function Home({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; cat?: string }> }) {
  const sp = await searchParams;
  const user = await currentUser();
  const fan = user && !user.isOrganiser ? user : null;
  const tab = TABS.some(([id]) => id === sp.tab) ? sp.tab! : "for-you";
  const firstName = fan?.name?.split(" ")[0];

  return (
    <>
      <SiteHeader current="events" />
      <main className="wrap page">
        <div className="row" style={{ alignItems: "flex-end" }}>
          <h1 className="display" style={{ fontSize: "clamp(44px, 6vw, 80px)", margin: 0 }}>
            {tab === "all" ? "All events" : firstName ? `For you, ${firstName}` : "For you"}
          </h1>
          <nav aria-label="Feed" className="segmented tabs">
            {TABS.map(([id, label]) => (
              <Link key={id} href={id === "for-you" ? "/" : `/?tab=${id}`} aria-current={tab === id ? "page" : undefined}>{label}</Link>
            ))}
          </nav>
        </div>
        {tab === "all" ? <AllEvents q={sp.q} cat={sp.cat} /> : <Feed userId={fan?.id ?? null} email={fan?.email ?? null} following={tab === "following"} />}
      </main>
      <SiteFooter />
    </>
  );
}

async function Feed({ userId, email, following }: { userId: string | null; email: string | null; following: boolean }) {
  const [events, artistList, past] = await Promise.all([
    feed(userId),
    userId ? allArtists(userId) : Promise.resolve([]),
    userId && email ? history(userId, email) : Promise.resolve([]),
  ]);
  const mine = artistList.filter((a) => a.followed);
  const toRate = past.find((p) => p.stars === null);
  const list = following ? events.filter((e) => e.because.length || e.followsSeries || e.liked || e.alerted) : events;
  const top = following ? list : list.filter((e) => e.score > 0);
  const more = following ? [] : list.filter((e) => e.score === 0);
  const [hero, ...rest] = top.length ? top : more.splice(0, 1);

  return (
    <>
      {userId ? (
        <section aria-label="Your artists" className="rail">
          {mine.map((a) => (
            <span key={a.id} className="rail-item">
              <Avatar name={a.name} src={a.photoUrl} size={64} ring />
              <span className="small">{a.name}</span>
            </span>
          ))}
          <Link href="/welcome?edit=1" className="rail-item">
            <span className="avatar add" style={{ width: 64, height: 64 }} aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" /></svg>
            </span>
            <span className="small">{mine.length ? "Edit" : "Add artists"}</span>
          </Link>
        </section>
      ) : (
        <div className="card row" style={{ marginTop: 20 }}>
          <span className="soft">Sign in and pick your artists: your feed puts their festivals first and tells you the moment tickets go on sale.</span>
          <Link href="/login" className="btn small">Sign in</Link>
        </div>
      )}

      {following && list.length === 0 && (
        <div className="card stack" style={{ marginTop: 24 }}>
          <strong>Nothing here yet</strong>
          <span className="muted">Follow artists or like an event and it shows up here.</span>
          <Link href="/welcome?edit=1" className="btn small" style={{ alignSelf: "flex-start" }}>Pick artists</Link>
        </div>
      )}

      <div className="feed">
        {hero && <FeedCard e={hero} big signedIn={!!userId} />}
        {toRate && !following && (
          <article className="card stack feed-note">
            <span className="small muted" style={{ fontWeight: 700, letterSpacing: "0.08em" }}>FROM YOUR HISTORY</span>
            <strong style={{ fontSize: 18 }}>You were at {toRate.name}. How was it?</strong>
            <RateStars eventId={toRate.eventId} stars={null} />
          </article>
        )}
        <div className="feed-grid">
          {rest.map((e) => <FeedCard key={e.id} e={e} signedIn={!!userId} />)}
        </div>
      </div>

      {more.length > 0 && (
        <section aria-label="Recommended">
          <h2 className="display">{top.length ? "Recommended for you" : "Coming up"}</h2>
          <div className="feed-grid">
            {more.map((e) => <FeedCard key={e.id} e={e} signedIn={!!userId} />)}
          </div>
        </section>
      )}

      {!userId && (
        <div className="card dashed row" style={{ marginTop: 48, padding: 28 }}>
          <div className="stack" style={{ gap: 6, maxWidth: 640 }}>
            <strong className="display" style={{ fontSize: 30 }}>Selling tickets?</strong>
            <span className="soft">Organisers verified by EPS create an event in minutes, choose their rules and watch every sale live.</span>
          </div>
          <Link href="/login?as=organiser" className="btn ghost">List your event</Link>
        </div>
      )}
    </>
  );
}

async function AllEvents({ q = "", cat = "" }: { q?: string; cat?: string }) {
  const category = CATEGORIES.some(([id]) => id === cat) ? cat : "";
  const query = q.trim().slice(0, 80);
  const events = await listEvents({ q: query || undefined, category: category || undefined });
  const link = (c: string) => `/?${new URLSearchParams({ tab: "all", ...(query ? { q: query } : {}), ...(c ? { cat: c } : {}) })}`;
  return (
    <>
      <form role="search" action="/" className="row" style={{ justifyContent: "flex-start", marginTop: 20 }}>
        <input type="hidden" name="tab" value="all" />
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
      <h2 className="display">{query || category ? `${events.length} found` : "On sale now"}</h2>
      {events.length === 0 && <p className="muted">No events match yet. Try another search.</p>}
      <div className="grid-cards">
        {events.map((e) => {
          const { day, month } = dayMonth(e.startsAt);
          return (
            <Link key={e.id} href={`/events/${e.id}`} className="event-card">
              <div className="tile photo" style={{ backgroundImage: `url(${coverFor(e, 800)})` }}>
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
    </>
  );
}
