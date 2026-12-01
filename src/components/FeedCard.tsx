import Link from "next/link";
import type { FeedEvent } from "@/lib/fan";
import { money } from "@/lib/money";
import { eventDate } from "@/lib/dates";
import { coverFor } from "@/lib/photos";
import { AlertButton, LikeButton } from "./EventActions";
import Countdown from "./Countdown";
import FriendsGoing from "./FriendsGoing";
import { monthsIn, tr, type Lang } from "@/lib/i18n";

export function becauseLine(names: string[], lang: Lang = "en") {
  if (names.length === 0) return null;
  const and = tr(lang, " and ");
  if (names.length <= 3) return tr(lang, "Because you follow {list}", { list: `${names.slice(0, -1).join(", ")}${names.length > 1 ? and : ""}${names[names.length - 1]}` });
  return tr(lang, "Because you follow {list} and {n} more", { list: names.slice(0, 2).join(", "), n: names.length - 2 });
}

export function when(e: { dateLabel: string | null; startsAt: Date }, lang: Lang = "en") {
  return e.dateLabel ? monthsIn(e.dateLabel, lang) : eventDate(e.startsAt, lang);
}

/** The picture area: a festival's logo on its brand colour, or the event photo. */
export function EventMedia({ e, big, badge }: { e: Pick<FeedEvent, "name" | "logoUrl" | "brandColor" | "coverId" | "coverUrl" | "category">; big?: boolean; badge?: string }) {
  return (
    <div className={`media${big ? " big" : ""}${e.logoUrl ? " brand" : " hero-photo"}`}
      style={e.logoUrl ? { background: e.brandColor ?? "var(--panel-2)" } : { backgroundImage: `url(${coverFor(e, big ? 1600 : 800)})` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {e.logoUrl && <img src={e.logoUrl} alt={`${e.name} logo`} />}
      {badge && <span className="badge media-badge">{badge}</span>}
    </div>
  );
}

export default function FeedCard({ e, big, signedIn }: { e: FeedEvent; big?: boolean; signedIn: boolean }) {
  const why = becauseLine(e.because) ?? (e.followsSeries ? `You follow ${e.name.replace(/\s+\d{4}$/, "")}` : null);
  const onSale = e.status === "on_sale";
  const drop = !onSale && e.onsaleAt && new Date(e.onsaleAt).getTime() > Date.now() ? new Date(e.onsaleAt).toISOString() : null;
  const badge = onSale ? (e.fromCents === null ? "SOLD OUT" : "ON SALE NOW") : drop ? "TICKET DROP" : "ANNOUNCED";
  const price = e.fromCents === null ? null : e.fromCents === 0 ? "Free" : `from ${money(e.fromCents, e.currency)}`;
  return (
    <article className={`feed-card${big ? " big" : ""}`}>
      <Link href={`/events/${e.id}`} className="feed-link" aria-label={e.name}>
        <EventMedia e={e} big={big} badge={badge} />
      </Link>
      {drop && <div className="drop-strip"><Countdown to={drop} /></div>}
      <div className="feed-body">
        <Link href={`/events/${e.id}`} className="feed-title display">{e.name}</Link>
        {why && signedIn && <span className="why">{why}</span>}
        <span className="soft">{when(e)} · {e.venue}{e.city ? `, ${e.city}` : ""}</span>
        <FriendsGoing friends={e.friendsGoing} />
        {e.going > 0 && e.friendsGoing.length === 0 && <span className="small muted">{e.going.toLocaleString("en-GB")} {e.going === 1 ? "fan has" : "fans have"} tickets</span>}
        <div className="feed-actions">
          <LikeButton eventId={e.id} liked={e.liked} likes={e.likes} />
          {onSale ? (
            <>
              {price && <strong className="price">{price}</strong>}
              <Link href={`/events/${e.id}`} className="btn small">Get tickets</Link>
            </>
          ) : (
            <AlertButton eventId={e.id} alerted={e.alerted} compact />
          )}
        </div>
      </div>
    </article>
  );
}
