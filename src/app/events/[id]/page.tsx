import Link from "next/link";
import { notFound } from "next/navigation";
import { getEvent } from "@/lib/inventory";
import { isUuid } from "@/lib/db";
import { money } from "@/lib/money";
import SiteHeader, { SiteFooter } from "@/components/SiteHeader";
import { coverFor } from "@/lib/photos";
import TicketPicker from "./TicketPicker";
import ResaleBuy from "./ResaleBuy";
import { currentUser } from "@/lib/auth";
import { pool } from "@/lib/db";
import { AlertButton, LikeButton, ShareButton } from "@/components/EventActions";
import { friendsGoingTo, openDueSales } from "@/lib/fan";
import Countdown from "@/components/Countdown";
import TurnTimer from "@/components/TurnTimer";
import { queueStatus } from "@/lib/queue";
import FriendsGoing from "@/components/FriendsGoing";
import { getT } from "@/lib/i18n-server";
import { when } from "@/components/FeedCard";

export const dynamic = "force-dynamic";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { t, lang } = await getT();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  await openDueSales(id); // a ticket drop whose time has come opens now
  const event = await getEvent(id);
  if (!event || event.status === "draft" || event.sandbox) notFound();
  const user = await currentUser();
  const { rows: [mine] } = await pool.query(
    `SELECT (SELECT count(*) FROM event_likes WHERE event_id = $1)::int AS likes,
            EXISTS (SELECT 1 FROM event_likes WHERE event_id = $1 AND user_id = $2::uuid) AS liked,
            EXISTS (SELECT 1 FROM event_alerts WHERE event_id = $1 AND user_id = $2::uuid AND notified_at IS NULL) AS alerted`,
    [id, user && !user.isOrganiser ? user.id : null],
  );
  const friends = user && !user.isOrganiser ? await friendsGoingTo(user.id, id) : [];
  // Queued drops: your turn's end time, if it's your turn now.
  const q = event.queueEnabled && event.status === "on_sale" && user && !user.isOrganiser ? await queueStatus(id, user.id) : null;
  const turn = q?.state === "admitted" ? q.expiresAt : null;
  const drop = event.status === "announced" && event.onsaleAt && new Date(event.onsaleAt).getTime() > Date.now() ? new Date(event.onsaleAt).toISOString() : null;
  const [cover, ...gallery] = event.photoIds;
  const heroImage = coverFor({ coverId: cover, coverUrl: event.coverUrl, category: event.category });

  const faqs: [string, string][] = [
    [
      t("Can I transfer a ticket?"),
      event.allowTransfers
        ? t("Yes, free, from your ticket wallet. The new owner gets a ticket in their name and your QR code stops working.")
        : t("No. The organiser has turned transfers off for this event, so each ticket stays with the person named on it."),
    ],
    [
      t("Can I resell a ticket?"),
      event.allowResale
        ? t("Yes, only here and never above the price you paid. Fans buying from you get a fresh ticket in their name.")
        : t("Resale isn't available for this event."),
    ],
    [t("What do I need at the gate?"), t("The live code in your account on your phone. It changes every 10 seconds, so screenshots and printouts won't get in. Each ticket works once.")],
  ];
  if (event.dynamicPricing) {
    faqs.push([t("Why might the price change?"), t("Prices step up as each ticket type sells: +10% once half are gone and +20% from 80%. Buying early always costs less.")]);
  }

  return (
    <>
      <SiteHeader current="events" />
      <section className={`hero ${event.logoUrl ? "hero-brand" : "hero-photo"}`}
        style={event.logoUrl ? { background: event.brandColor ?? "var(--panel-2)" } : { backgroundImage: `url(${heroImage})` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {event.logoUrl && <img src={event.logoUrl} alt={`${event.name} logo`} className="hero-logo" />}
        <div className="wrap" style={{ paddingTop: 24, paddingBottom: 40, minHeight: "clamp(260px, 42vh, 460px)", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 32 }}>
          <Link href="/" className="btn small dark" style={{ alignSelf: "flex-start" }}>{t("← All events")}</Link>
          <div className="stack" style={{ gap: 8 }}>
            <span className="badge" style={{ alignSelf: "flex-start", background: "var(--accent)", color: "var(--accent-ink)" }}>{t(event.category).toUpperCase()}</span>
            <h1 className={`display${event.logoUrl ? " sr-only" : ""}`} style={{ fontSize: "clamp(40px, 7vw, 96px)", margin: 0, maxWidth: 1000 }}>{event.name}</h1>
          </div>
        </div>
      </section>

      <main className="wrap page split">
        <div className="main">
          {event.logoUrl && <h2 className="display" style={{ marginTop: 0, fontSize: "clamp(34px, 5vw, 56px)" }}>{event.name}</h2>}
          <div className="row" style={{ justifyContent: "flex-start", gap: 8, marginBottom: 16 }}>
            <LikeButton eventId={event.id} liked={mine.liked} likes={mine.likes} />
            <ShareButton name={event.name} />
            <FriendsGoing friends={friends} lang={lang} />
          </div>
          <div className="grid-2">
            <div className="card">
              <span className="small muted">{t("WHEN")}</span>
              <div style={{ fontWeight: 700, marginTop: 4 }}>{when(event, lang)}</div>
            </div>
            <div className="card">
              <span className="small muted">{t("WHERE")}</span>
              <div style={{ fontWeight: 700, marginTop: 4 }}>{event.venue}</div>
              {event.city && <div className="small muted">{event.city}</div>}
            </div>
          </div>

          {event.description && (
            <>
              <h2 className="display">{t("About")}</h2>
              <p className="soft" style={{ fontSize: 17, lineHeight: 1.6, maxWidth: 680, whiteSpace: "pre-line" }}>{event.description}</p>
            </>
          )}

          {gallery.length > 0 && (
            <>
              <h2 className="display">{t("Photos")}</h2>
              <div className="grid-cards" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}>
                {gallery.map((p, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={p} src={`/api/photos/${p}`} alt={`${event.name}, ${i + 2}`} loading="lazy" style={{ width: "100%", height: 160, objectFit: "cover", borderRadius: 3, border: "2px solid var(--line-2)" }} />
                ))}
              </div>
            </>
          )}

          {event.allowResale && (
            <>
              <h2 className="display">{t("Fan resale")}</h2>
              <p className="muted small">{t("Tickets from fans who can't go. Never above the price they paid; you get a new ticket in your name.")}</p>
              {event.listings.length === 0 ? (
                <p className="muted">{t("No resale tickets right now.")}</p>
              ) : (
                <div className="stack">
                  {event.listings.map((l) => (
                    <ResaleBuy key={l.id} listingId={l.id} typeName={l.typeName} price={money(l.priceCents, event.currency)}
                      below={l.priceCents < l.faceValueCents ? money(l.faceValueCents, event.currency) : null} />
                  ))}
                </div>
              )}
            </>
          )}

          <h2 className="display">{t("Good to know")}</h2>
          <div className="card" style={{ padding: 0 }}>
            {faqs.map(([q, a]) => (
              <details key={q} style={{ borderBottom: "1px solid var(--line)", padding: "4px 18px" }}>
                <summary style={{ minHeight: 50, display: "flex", alignItems: "center", fontWeight: 600, cursor: "pointer" }}>{q}</summary>
                <p className="soft" style={{ marginTop: 0 }}>{a}</p>
              </details>
            ))}
          </div>
        </div>

        <aside className="side card" aria-label={t("Tickets")} style={{ padding: 24 }}>
          <h2 className="display" style={{ marginTop: 0 }}>{event.status === "announced" ? t("Coming soon") : t("Choose your pass")}</h2>
          {event.status === "announced" ? (
            <div className="stack">
              {drop && <Countdown to={drop} big />}
              <p className="soft" style={{ margin: 0 }}>{drop ? t("Tickets go on sale at this time. Ask for a reminder and we'll email you the moment they do.") : t("Tickets aren't on sale yet. We'll email you the moment they are.")}</p>
              {event.queueEnabled && drop && (
                <a className="btn block" href={`/events/${event.id}/queue`}>{t("Join the waiting room")}</a>
              )}
              <AlertButton eventId={event.id} alerted={mine.alerted} block />
            </div>
          ) : event.status === "on_sale" && event.queueEnabled && !turn ? (
            <div className="stack">
              <p className="soft" style={{ margin: 0 }}>{t("Lots of fans are buying right now, so there's a queue. Everyone gets a fair turn and 10 minutes to buy.")}</p>
              <a className="btn block" href={`/events/${event.id}/queue`}>{t("Join the queue")}</a>
            </div>
          ) : event.status === "on_sale" ? (
            <>
            {turn && <TurnTimer until={turn} />}
            <TicketPicker
              signedIn={!!user && !user.isOrganiser}
              eventId={event.id}
              currency={event.currency}
              dynamicPricing={event.dynamicPricing}
              types={event.ticketTypes}
              turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
            />
            </>
          ) : (
            <p className="muted">{t("Sales for this event are closed.")}</p>
          )}
          <div className="stack small soft" style={{ marginTop: 16, gap: 6 }}>
            <span>{t("Every ticket carries the fan's name: no scalpers")}</span>
            {event.allowTransfers && <span>{t("Free transfers if plans change")}</span>}
            {event.allowResale && <span>{t("Fair resale, capped at face value")}</span>}
          </div>
        </aside>
      </main>
      <SiteFooter />
    </>
  );
}
