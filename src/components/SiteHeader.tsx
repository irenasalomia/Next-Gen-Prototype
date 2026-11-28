import Link from "next/link";
import { currentUser } from "@/lib/auth";

// Fans and organisers each see only their own area: a signed-in fan gets "My tickets",
// a signed-in organiser gets "Dashboard". Nobody is offered a switch between the two.
export default async function SiteHeader({ current }: { current?: "events" | "tickets" }) {
  const user = await currentUser();
  return (
    <header className="site-header">
      <div className="wrap">
        <Link href="/" className="brand">EPS</Link>
        <nav aria-label="Main" className="nav">
          <Link href="/" aria-current={current === "events" ? "page" : undefined}>Events</Link>
        </nav>
        {user ? (
          <div className="row" style={{ gap: 8 }}>
            {user.isOrganiser ? (
              <Link href="/org/insights" className="btn small">Dashboard</Link>
            ) : (
              <Link href="/tickets" className="btn small" aria-current={current === "tickets" ? "page" : undefined}>My tickets</Link>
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
        <span className="photo-credit">Stock photos: Unsplash</span>
      </div>
    </footer>
  );
}
