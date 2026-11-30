import Link from "next/link";
import { currentUser } from "@/lib/auth";
import Logo from "./Logo";

// Fans and organisers each see only their own area: a signed-in fan gets "My account",
// a signed-in organiser gets "Dashboard". "For organisers" shows only to visitors who aren't signed in.
export default async function SiteHeader({ current }: { current?: "events" | "all" | "account" }) {
  const user = await currentUser();
  return (
    <header className="site-header">
      <div className="wrap">
        <Link href="/" className="brand" aria-label="EPS home"><Logo size={64} full /></Link>
        <nav aria-label="Main" className="nav">
          <Link href="/" aria-current={current === "events" ? "page" : undefined}>{user && !user.isOrganiser ? "For you" : "Events"}</Link>
          <Link href="/?tab=all" aria-current={current === "all" ? "page" : undefined}>All events</Link>
          {!user && <Link href="/login?as=organiser">For organisers</Link>}
        </nav>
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
