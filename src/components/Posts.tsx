import Link from "next/link";
import type { Activity, FeedEvent, Friend } from "@/lib/fan";
import { money } from "@/lib/money";
import { coverFor } from "@/lib/photos";
import { AlertButton, LikeButton, ShareButton } from "./EventActions";
import Countdown from "./Countdown";
import FriendsGoing, { friendsLine } from "./FriendsGoing";
import { becauseLine, when } from "./FeedCard";
import { getT } from "@/lib/i18n-server";
import { tr, type Lang } from "@/lib/i18n";

function ago(d: Date, lang: Lang) {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 60) return tr(lang, "{n} min ago", { n: Math.max(1, m) });
  if (m < 60 * 24) return tr(lang, "{n} h ago", { n: Math.round(m / 60) });
  const days = Math.round(m / 1440);
  return days === 1 ? tr(lang, "yesterday") : tr(lang, "{n} days ago", { n: days });
}

function names(list: Friend[]) {
  return list.map((f) => f.name);
}

/** Round badge for an event: its logo on the brand colour, or a coloured dot. */
function EventBadge({ e, size = 40 }: { e: Pick<FeedEvent, "name" | "logoUrl" | "brandColor">; size?: number }) {
  return (
    <span className="post-badge" style={{ width: size, height: size, background: e.brandColor ?? "var(--panel-2)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {e.logoUrl && <img src={e.logoUrl} alt="" />}
    </span>
  );
}

export async function EventPost({ e, signedIn }: { e: FeedEvent; signedIn: boolean }) {
  const { t, lang } = await getT();
  const num = (n: number) => n.toLocaleString(lang === "ro" ? "ro-RO" : "en-GB");
  const onSale = e.status === "on_sale";
  const drop = !onSale && e.onsaleAt && new Date(e.onsaleAt).getTime() > Date.now() ? new Date(e.onsaleAt).toISOString() : null;
  const why = signedIn ? becauseLine(e.because, lang) ?? (e.followsSeries ? t("A festival you follow") : null) : null;
  const sub = drop ? t("Ticket drop") : why ?? (e.featured ? t("Featured") : t("Recommended for you"));
  const price = onSale && e.fromCents !== null ? (e.fromCents === 0 ? t("Free") : t("from {price}", { price: money(e.fromCents, e.currency) })) : null;
  const soldOut = onSale && e.fromCents === null;

  let social: React.ReactNode = null;
  if (e.friendsGoing.length) social = <FriendsGoing friends={e.friendsGoing} lang={lang} />;
  else if (drop && e.waiting > 0) social = <span><strong>{num(e.waiting)}</strong> {e.waiting === 1 ? t("fan is waiting") : t("fans are waiting")}{e.friendsWaiting.length ? <>{t(", including")}{" "}<strong>{names(e.friendsWaiting).slice(0, 2).join(t(" and "))}</strong></> : ""}</span>;
  else if (e.friendsLiked.length) social = <span>{t("Liked by")}{" "}<strong>{names(e.friendsLiked)[0]}</strong>{e.likes > 1 ? <>{t(" and ")}{num(e.likes - 1)} {e.likes - 1 === 1 ? t("other") : t("others")}</> : ""}</span>;
  else if (e.likes > 0) social = <span><strong>{num(e.likes)}</strong> {e.likes === 1 ? t("like") : t("likes")}</span>;

  return (
    <article className="post">
      <header className="post-head">
        <EventBadge e={e} />
        <span className="stack" style={{ gap: 0, flex: 1, minWidth: 0 }}>
          <Link href={`/events/${e.id}`} className="post-name">{e.name}</Link>
          <span className={`small ${why && !drop ? "lime" : "muted"}`}>{sub}</span>
        </span>
        <span className={`badge ${drop ? "amber" : ""}`} style={{ fontSize: 11 }}>{drop ? t("DROP") : onSale ? (soldOut ? t("SOLD OUT") : t("ON SALE")) : t("SOON")}</span>
      </header>
      <Link href={`/events/${e.id}`} className="post-media" aria-label={e.name}
        style={drop ? { background: e.brandColor ?? "var(--amber)" } : e.logoUrl ? { background: e.brandColor ?? "var(--panel-2)" } : { backgroundImage: `url(${coverFor(e, 1000)})` }}>
        {drop ? (
          <Countdown to={drop} big />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          e.logoUrl && <img src={e.logoUrl} alt={`${e.name} logo`} />
        )}
      </Link>
      <div className="post-actions">
        <LikeButton eventId={e.id} liked={e.liked} likes={0} />
        <ShareButton name={e.name} />
        <span style={{ flex: 1 }} />
        {onSale && !soldOut ? (
          <Link href={`/events/${e.id}`} className="btn small">{t("Get tickets")}</Link>
        ) : !onSale ? (
          <AlertButton eventId={e.id} alerted={e.alerted} compact />
        ) : null}
      </div>
      <div className="post-text">
        {social && <span className="small">{social}</span>}
        <span className="small soft">{when(e, lang)} · {e.venue}{e.city ? `, ${e.city}` : ""}{price ? ` · ${price}` : ""}</span>
      </div>
    </article>
  );
}

export async function ActivityPost({ a, e }: { a: Activity; e?: FeedEvent }) {
  const { t, lang } = await getT();
  return (
    <article className="post">
      <header className="post-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="post-face" src={`/api/users/${a.friendId}/photo`} alt="" width={40} height={40} />
        <span className="stack" style={{ gap: 0, flex: 1 }}>
          <strong style={{ fontSize: 15 }}>{a.tickets === 1 ? t("{name} got a ticket", { name: a.friendName }) : t("{name} got {n} tickets", { name: a.friendName, n: a.tickets })}</strong>
          <span className="small muted">{ago(a.at, lang)}</span>
        </span>
      </header>
      <div className="post-row">
        {e ? <EventBadge e={e} size={88} /> : <span className="post-badge" style={{ width: 88, height: 88 }} />}
        <span className="stack" style={{ gap: 4, flex: 1, minWidth: 0 }}>
          <strong className="display" style={{ fontSize: 24 }}>{a.eventName}</strong>
          {e && <span className="small soft">{when(e, lang)} · {e.venue}</span>}
          {e && e.friendsGoing.length > 1 && <span className="small lime" style={{ fontWeight: 700 }}>{friendsLine(e.friendsGoing, lang)}</span>}
        </span>
      </div>
      <div className="post-actions">
        <Link href={`/events/${a.eventId}`} className="btn small block">{t("Go with")}{" "}{a.friendName}</Link>
      </div>
    </article>
  );
}
