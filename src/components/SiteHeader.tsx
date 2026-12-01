import Link from "next/link";
import { currentUser } from "@/lib/auth";
import Logo from "./Logo";

// Fans and organisers each see only their own area: a signed-in fan gets "My account",
// a signed-in organiser gets "Dashboard". Organisers sign in from the "Selling tickets?" card or /login?as=organiser.
export default async function SiteHeader({ current, query = "" }: { current?: "events" | "all" | "account"; query?: string }) {
  const user = await currentUser();
  return (
    <header className="site-header">
      <div className="wrap">
        <Link href="/" className="brand" aria-label="EPS home"><Logo size={64} full /></Link>
        <nav aria-label="Main" className="nav">
          {user && !user.isOrganiser ? (
            <>
              <Link href="/" aria-current={current === "events" ? "page" : undefined}>For you</Link>
              <Link href="/?tab=all" aria-current={current === "all" ? "page" : undefined}>All events</Link>
            </>
          ) : (
            // Visitors and organisers: one link to the events.
            <Link href="/" aria-current={current === "events" || current === "all" ? "page" : undefined}>Events</Link>
          )}
        </nav>
        {!user?.isOrganiser && (
          <form role="search" action="/" className="header-search">
            <input type="hidden" name="tab" value="all" />
            <label htmlFor="site-q" className="sr-only">Search events</label>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
            <input id="site-q" name="q" type="search" defaultValue={query} placeholder="Search artists, events" />
          </form>
        )}
        {user ? (
          <div className="row" style={{ gap: 8 }}>
            {user.isOrganiser ? (
              <Link href="/org/insights" className="btn small">Dashboard</Link>
            ) : (
              <Link href="/account" className="me-link" aria-current={current === "account" ? "page" : undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img data-me-photo src="/api/me/photo" alt="" width={36} height={36} />
                <span>My account</span>
              </Link>
            )}
            <form method="post" action="/api/auth/logout">
              <button type="submit" className="btn small ghost">Sign out</button>
            </form>
          </div>
        ) : (
          <Link href="/login" className="btn small ghost">Sign in</Link>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap row">
        <span>EPS · prototype · payments in Stripe test mode</span>
        <span className="photo-credit">Stock photos: Unsplash · Festival logos belong to their owners</span>
      </div>
    </footer>
  );
}
