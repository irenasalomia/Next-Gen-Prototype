import Link from "next/link";
import { requireFan } from "@/lib/auth";
import { walletTickets } from "@/lib/inventory";
import { artists, favouriteEvents, friendsOverview, history } from "@/lib/fan";
import FriendsPanel from "./FriendsPanel";
import { ticketKey } from "@/lib/qr";
import { money } from "@/lib/money";
import SiteHeader, { SiteFooter } from "@/components/SiteHeader";
import Avatar from "@/components/Avatar";
import { getT } from "@/lib/i18n-server";
import PhotoUpload from "@/components/PhotoUpload";
import RateStars from "@/components/RateStars";
import { AlertButton, LikeButton } from "@/components/EventActions";
import { EventMedia, when } from "@/components/FeedCard";
import WalletClient, { type WalletItem } from "./WalletClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "My account", robots: { index: false } };

const TABS = [["wallet", "My wallet"], ["friends", "Friends"], ["favourites", "My favourites"], ["history", "My history"]] as const;

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireFan("/account");
  const { t: tt, lang } = await getT();
  const loc = lang === "ro" ? "ro-RO" : "en-GB";
  const { tab: t } = await searchParams;
  const tab = TABS.some(([id]) => id === t) ? t! : "wallet";
  const secret = process.env.QR_SECRET;
  if (!secret) throw new Error("QR_SECRET is not set");

  const [tickets, past, favs, artistList, social] = await Promise.all([
    walletTickets(user.email), history(user.id, user.email), favouriteEvents(user.id), artists(user.id), friendsOverview(user.id),
  ]);
  const mine = tickets.filter((x) => x.mine && x.status !== "used" && new Date(x.startsAt).getTime() > Date.now() - 24 * 3600_000);
  const forOthers = tickets.filter((x) => !x.mine);
  const followed = artistList.filter((a) => a.followed);

  const wallet: WalletItem[] = mine.map((x) => ({
    id: x.id, eventName: x.eventName, typeName: x.typeName, holderName: x.holderName,
    when: when(x, lang), venue: x.city ? `${x.venue}, ${x.city}` : x.venue, status: x.status,
    brandColor: x.brandColor,
    // Only a valid ticket gets its key, so only it can show a working code.
    key: x.status === "valid" ? ticketKey(x.id, secret) : null,
    ref: `TICKET ${x.id.slice(0, 8).toUpperCase()}`,
    canTransfer: x.allowTransfers && x.status === "valid", canResell: x.allowResale && x.eventOnSale && x.status === "valid",
    faceValueCents: x.faceValueCents, faceValue: money(x.faceValueCents, x.currency), currency: x.currency,
    transfer: x.transfer, listingPrice: x.listingPriceCents !== null ? money(x.listingPriceCents, x.currency) : null, listingHeld: x.listingHeld,
  }));

  return (
    <>
      <SiteHeader current="account" />
      <main className="wrap page">
        <section className="row" style={{ justifyContent: "flex-start", gap: 20 }}>
          <PhotoUpload />
          <div className="stack" style={{ gap: 2, flex: "1 1 240px" }}>
            <h1 className="display" style={{ margin: 0, fontSize: "clamp(34px, 5vw, 52px)" }}>{user.name ?? tt("My account")}</h1>
            <span className="muted">{user.email}</span>
          </div>
          <dl className="stat-strip">
            <div><dt>{tt("Upcoming")}</dt><dd>{mine.length}</dd></div>
            <div><dt>{tt("Events seen")}</dt><dd>{past.length}</dd></div>
            <div><dt>{tt("Friends")}</dt><dd>{social.friends.length}</dd></div>
          </dl>
        </section>

        <nav aria-label={tt("My account")} className="underline-tabs">
          {TABS.map(([id, label]) => (
            <Link key={id} href={id === "wallet" ? "/account" : `/account?tab=${id}`} aria-current={tab === id ? "page" : undefined}>
              {tt(label)}{id === "friends" && social.incoming.length > 0 && <span className="count-dot">{social.incoming.length}</span>}
            </Link>
          ))}
        </nav>

        {tab === "wallet" && (
          <>
            {wallet.length === 0 ? (
              <div className="card stack">
                <span>{tt("No upcoming tickets in your name.")}</span>
                <Link href="/" className="btn small" style={{ alignSelf: "flex-start" }}>{tt("Find an event")}</Link>
              </div>
            ) : (
              <WalletClient tickets={wallet} />
            )}
            {forOthers.length > 0 && (
              <>
                <h2 className="display">{tt("Tickets you bought for others")}</h2>
                <div className="card stack">
                  {forOthers.map((x) => (
                    <div key={x.id} className="row" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 10 }}>
                      <span><strong>{x.holderName}</strong> <span className="muted">· {x.eventName} · {x.typeName}</span></span>
                      <span className="small muted">{tt("Sent to")}{" "}{x.holderEmail}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {tab === "friends" && <FriendsPanel {...social} />}

        {tab === "favourites" && (
          <div className="stack" style={{ gap: 28 }}>
            <section className="stack">
              <div className="row">
                <h2 style={{ margin: 0, fontSize: 20 }}>{tt("Artists you follow")}</h2>
                <Link href="/welcome?edit=1&next=/account?tab=favourites" className="btn small ghost">{tt("Edit artists")}</Link>
              </div>
              {followed.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tt("None yet.")}</p> : (
                <div className="grid-cards" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(200px, 100%), 1fr))", gap: 12 }}>
                  {followed.map((a) => (
                    <div key={a.id} className="card row" style={{ justifyContent: "flex-start", flexWrap: "nowrap", padding: 12 }}>
                      <Avatar name={a.name} src={a.photoUrl} size={48} />
                      <span className="stack" style={{ gap: 0 }}><strong>{a.name}</strong><span className="small muted">{a.knownFor || a.genre}</span></span>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section className="stack">
              <h2 style={{ margin: 0, fontSize: 20 }}>{tt("Saved events and alerts")}</h2>
              {favs.length === 0 && <p className="muted" style={{ margin: 0 }}>{tt("Like an event, or ask to be told when it goes on sale, and it appears here.")}</p>}
              {favs.map((e) => (
                <div key={e.id} className="card fav-row">
                  <Link href={`/events/${e.id}`} className="fav-thumb"><EventMedia e={e} /></Link>
                  <div className="stack" style={{ gap: 2, flex: "1 1 220px" }}>
                    <Link href={`/events/${e.id}`} style={{ color: "var(--text)", fontWeight: 700, textDecoration: "none" }}>{e.name}</Link>
                    <span className="small muted">{when(e, lang)} · {e.city || e.venue}</span>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <LikeButton eventId={e.id} liked={e.liked} likes={0} />
                    {e.status === "on_sale" ? <Link href={`/events/${e.id}`} className="btn small">{tt("Get tickets")}</Link> : <AlertButton eventId={e.id} alerted={e.alerted} />}
                  </div>
                </div>
              ))}
            </section>
          </div>
        )}

        {tab === "history" && (
          <section className="stack">
            <h2 style={{ margin: 0, fontSize: 20 }}>{tt("Events you've been to")}</h2>
            {past.length === 0 && <p className="muted" style={{ margin: 0 }}>{tt("Once you've been to an event, it shows up here with the time you got in.")}</p>}
            {past.map((p) => (
              <div key={p.eventId} className="card fav-row">
                <span className="date-chip" style={{ background: p.brandColor ?? "var(--accent)" }}>
                  <span className="display">{new Date(p.startsAt).toLocaleDateString(loc, { day: "numeric", timeZone: "Europe/Bucharest" })}</span>
                  <span>{new Date(p.startsAt).toLocaleDateString(loc, { month: "short", year: "2-digit", timeZone: "Europe/Bucharest" }).replace(".", "").toUpperCase()}</span>
                </span>
                <div className="stack" style={{ gap: 2, flex: "1 1 240px" }}>
                  <strong>{p.name}</strong>
                  <span className="small muted">
                    {p.city || p.venue}
                    {p.checkedInAt ? ` · ${tt("got in at {time}", { time: new Date(p.checkedInAt).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" }) })}` : ""}
                    {p.tickets > 1 ? ` · ${tt("{n} tickets", { n: p.tickets })}` : ""}
                  </span>
                </div>
                <RateStars eventId={p.eventId} stars={p.stars} />
              </div>
            ))}
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
