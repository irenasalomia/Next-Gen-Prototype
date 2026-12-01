import Link from "next/link";
import { listEvents } from "@/lib/inventory";
import { feed, artists as allArtists, history, friendsOverview, friendActivity, type FeedEvent } from "@/lib/fan";
import { money } from "@/lib/money";
import { dayMonth } from "@/lib/dates";
import SiteHeader, { SiteFooter } from "@/components/SiteHeader";
import { currentUser } from "@/lib/auth";
import { coverFor } from "@/lib/photos";
import Avatar from "@/components/Avatar";
import RateStars from "@/components/RateStars";
import AddFriendForm from "@/components/AddFriendForm";
import { ActivityPost, EventPost } from "@/components/Posts";

export const dynamic = "force-dynamic";

const CATEGORIES = [["", "All"], ["festival", "Festivals"], ["concert", "Concerts"], ["comedy", "Comedy"], ["family", "Family"]] as const;

export default async function Home({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; cat?: string }> }) {
  const sp = await searchParams;
  const user = await currentUser();
  const fan = user && !user.isOrganiser ? user : null;
  const all = sp.tab === "all" || !!sp.q;

  return (
    <>
      <SiteHeader current={all ? "all" : "events"} query={sp.q ?? ""} />
      <main className="wrap page">
        <div className="discover">
          <div className={`discover-main${all ? " wide" : ""}`}>
            {all ? <AllEvents q={sp.q} cat={sp.cat} /> : <Feed userId={fan?.id ?? null} email={fan?.email ?? null} />}
          </div>
          {!all && <Side userId={fan?.id ?? null} />}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

async function Feed({ userId, email }: { userId: string | null; email: string | null }) {
  const [events, artistList, past, social, activity] = await Promise.all([
    feed(userId),
    allArtists(userId),
    userId && email ? history(userId, email) : Promise.resolve([]),
    userId ? friendsOverview(userId) : Promise.resolve(null),
    userId ? friendActivity(userId) : Promise.resolve([]),
  ]);
  const mine = artistList.filter((a) => a.followed);
  const storyArtists = (mine.length ? mine : artistList.slice(0, 8));
  const toRate = past.find((p) => p.stars === null);
  const byId = new Map(events.map((e) => [e.id, e] as [string, FeedEvent]));

  // Drops (with a countdown) first, then the ranked feed. Friend activity and a rating
  // question are slotted in between, like posts from people you know.
  const drops = events.filter((e) => e.status === "announced" && e.onsaleAt && new Date(e.onsaleAt).getTime() > Date.now());
  const rest = events.filter((e) => !drops.includes(e));
  const posts: React.ReactNode[] = [];
  const acts = [...activity];
  [...drops, ...rest].forEach((e, i) => {
    posts.push(<EventPost key={e.id} e={e} signedIn={!!userId} />);
    if ((i === 0 || i === 2 || i === 4) && acts.length) {
      const a = acts.shift()!;
      posts.push(<ActivityPost key={`a-${a.friendId}-${a.eventId}`} a={a} e={byId.get(a.eventId)} />);
    }
    if (i === 1 && toRate) {
      posts.push(
        <article key="rate" className="post" style={{ padding: 18 }}>
          <div className="stack">
            <span className="small muted" style={{ fontWeight: 700, letterSpacing: "0.08em" }}>FROM YOUR HISTORY</span>
            <strong style={{ fontSize: 18 }}>You were at {toRate.name}. How was it?</strong>
            <RateStars eventId={toRate.eventId} stars={null} />
          </div>
        </article>,
      );
    }
  });

  return (
    <>
      <div className="stories-top"><Stories friends={social?.friends ?? []} artists={storyArtists} signedIn={!!userId} hasOwn={mine.length > 0} /></div>

      {!userId && (
        <div className="post row" style={{ padding: 18 }}>
          <span className="soft">Sign in to see what your friends are going to, and festivals by the artists you love first.</span>
          <Link href="/login" className="btn small">Sign in</Link>
        </div>
      )}

      <div className="posts">{posts}</div>
    </>
  );
}

type StoryFriend = { id: string; name: string; going: string[] };
type StoryArtist = { id: string; name: string; photoUrl: string | null; followed: boolean };

/** Friends and Your artists as small bubbles. */
function Stories({ friends, artists, signedIn, hasOwn }: { friends: StoryFriend[]; artists: StoryArtist[]; signedIn: boolean; hasOwn: boolean }) {
  return (
    <div className="stories">
      {signedIn && (
        <section aria-label="Friends" className="story-group">
          <span className="story-label">Friends</span>
          <div className="story-row">
            {friends.map((f) => (
              <Link key={f.id} href="/account?tab=friends" className="story" title={f.going.length ? `${f.name} is going to ${f.going[0]}` : f.name}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <span className={`story-ring${f.going.length ? " live" : ""}`}><img src={`/api/users/${f.id}/photo`} alt="" /></span>
                <span className="small">{f.name.split(" ")[0]}</span>
              </Link>
            ))}
            <Link href="/account?tab=friends" className="story" aria-label="Add a friend">
              <span className="story-ring add" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M12 5v14M5 12h14" /></svg>
              </span>
              <span className="small">Add</span>
            </Link>
          </div>
        </section>
      )}
      <section aria-label={hasOwn ? "Your artists" : "Artists"} className="story-group">
        <span className="story-label">{hasOwn ? "Your artists" : "Artists"}</span>
        <div className="story-row">
          {artists.map((a) => (
            <span key={a.id} className="story" title={a.name}>
              <span className={`story-ring${a.followed ? " artist" : ""}`}><Avatar name={a.name} src={a.photoUrl} size={44} /></span>
              <span className="small">{a.name}</span>
            </span>
          ))}
          {signedIn && (
            <Link href="/welcome?edit=1" className="story" aria-label="Edit your artists">
              <span className="story-ring add" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M12 5v14M5 12h14" /></svg>
              </span>
              <span className="small">{hasOwn ? "Edit" : "Add"}</span>
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}

async function Side({ userId }: { userId: string | null }) {
  const [social, artistList] = await Promise.all([userId ? friendsOverview(userId) : Promise.resolve(null), allArtists(userId)]);
  const going = social ? social.friends.filter((f) => f.going.length) : [];
  const mine = artistList.filter((a) => a.followed);
  return (
    <aside className="discover-side">
      <section className="card stories-side" aria-label="Friends and artists">
        <Stories friends={social?.friends ?? []} artists={mine.length ? mine : artistList.slice(0, 8)} signedIn={!!userId} hasOwn={mine.length > 0} />
      </section>
      {userId ? (
        <>
          <section className="card stack" aria-label="Friends going soon">
            <h2 style={{ margin: 0, fontSize: 16 }}>Friends going soon</h2>
            {going.length === 0 && <span className="small muted">When friends get tickets, you&apos;ll see them here.</span>}
            {going.slice(0, 6).map((f) => (
              <div key={f.id} className="row" style={{ justifyContent: "flex-start", flexWrap: "nowrap", gap: 12 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="friend-photo" src={`/api/users/${f.id}/photo`} alt="" width={40} height={40} style={{ width: 40, height: 40 }} />
                <span className="stack" style={{ gap: 0, minWidth: 0 }}><strong style={{ fontSize: 14 }}>{f.name}</strong><span className="small muted">{f.going[0]}{f.going.length > 1 ? ` +${f.going.length - 1}` : ""}</span></span>
              </div>
            ))}
            {social && social.incoming.length > 0 && (
              <Link href="/account?tab=friends" className="small" style={{ fontWeight: 700 }}>{social.incoming.length} friend {social.incoming.length === 1 ? "request" : "requests"} waiting</Link>
            )}
          </section>
          <section className="card stack" aria-label="Add friends">
            <h2 style={{ margin: 0, fontSize: 16 }}>Add friends</h2>
            <span className="small muted">See who&apos;s going and go together.</span>
            <AddFriendForm />
            <Link href="/account?tab=friends" className="small">All friends</Link>
          </section>
        </>
      ) : (
        <section className="card stack">
          <h2 style={{ margin: 0, fontSize: 16 }}>Better with friends</h2>
          <span className="small muted">Add friends to see who&apos;s going, and get tickets together.</span>
          <Link href="/login" className="btn small" style={{ alignSelf: "flex-start" }}>Sign in</Link>
        </section>
      )}
      {!userId && (
        <section className="card dashed stack">
          <strong>Selling tickets?</strong>
          <span className="small muted">Organisers verified by EPS create an event in minutes and watch every sale live.</span>
          <Link href="/login?as=organiser" className="small" style={{ fontWeight: 700 }}>List your event</Link>
        </section>
      )}
    </aside>
  );
}

async function AllEvents({ q = "", cat = "" }: { q?: string; cat?: string }) {
  const category = CATEGORIES.some(([id]) => id === cat) ? cat : "";
  const query = q.trim().slice(0, 80);
  const events = await listEvents({ q: query || undefined, category: category || undefined });
  const link = (c: string) => `/?${new URLSearchParams({ tab: "all", ...(query ? { q: query } : {}), ...(c ? { cat: c } : {}) })}`;
  return (
    <>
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
