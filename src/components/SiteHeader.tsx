import Link from "next/link";
import { currentUser } from "@/lib/auth";

export default async function SiteHeader({ current }: { current?: "events" | "tickets" | "organisers" }) {
  const user = await currentUser();
  return (
    <header className="site-header">
      <div className="wrap">
        <Link href="/" className="brand">EPS</Link>
        <nav aria-label="Main" className="nav">
          <Link href="/" aria-current={current === "events" ? "page" : undefined}>Events</Link>
          <Link
            href={user?.isOrganiser ? "/org/insights" : "/login?role=organiser&next=/org/insights"}
            aria-current={current === "organisers" ? "page" : undefined}
          >
            For organisers
          </Link>
        </nav>
        {user ? (
          <div className="row" style={{ gap: 8 }}>
            <Link href="/tickets" className="btn small" aria-current={current === "tickets" ? "page" : undefined}>
              My tickets
            </Link>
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
        <span>Card 4242 4242 4242 4242 pays · 4000 0000 0000 0002 is declined</span>
      </div>
    </footer>
  );
}

/** Lime "sunset" artwork used when an event has no photo. */
export function Sunset() {
  return (
    <svg className="sunset" viewBox="0 0 1440 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <circle cx="1060" cy="150" r="120" fill="#0B0B0F" />
      <rect x="0" y="262" width="1440" height="12" fill="#D4FF3A" />
      <rect x="0" y="286" width="1440" height="9" fill="#0B0B0F" />
      <rect x="0" y="308" width="1440" height="9" fill="#0B0B0F" />
      <rect x="0" y="330" width="1440" height="9" fill="#0B0B0F" />
    </svg>
  );
}
