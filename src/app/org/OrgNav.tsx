import Link from "next/link";
import PhotoUpload from "@/components/PhotoUpload";
import Logo from "@/components/Logo";

// Organiser top bar: sections on the left, "New event", and the organiser's photo with a small menu.
export default function OrgNav({ current, name }: { current: "insights" | "create"; name: string }) {
  return (
    <header className="org-top">
      <div className="org-top-inner">
        <Link href="/org/insights" className="brand row" style={{ gap: 10, flexWrap: "nowrap" }} aria-label="EPS Organiser home"><Logo size={52} full /><span className="muted" style={{ letterSpacing: "0.06em", fontWeight: 500 }}>Organiser</span></Link>
        <nav aria-label="Organiser" className="org-tabs">
          <Link href="/org/insights" aria-current={current === "insights" ? "page" : undefined}>Insights</Link>
          <Link href="/org/events/new" aria-current={current === "create" ? "page" : undefined}>Create event</Link>
          <Link href="/gate">Gate scanner</Link>
        </nav>
        <Link href="/org/events/new" className="btn small org-new">New event</Link>
        <details className="org-me">
          <summary aria-label={`${name}, account menu`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img data-me-photo src="/api/me/photo" alt="" width={36} height={36} />
            <span className="org-me-name">{name}</span>
          </summary>
          <div className="org-menu">
            <PhotoUpload size={72} label="Change your photo" />
            <span className="small muted" style={{ overflowWrap: "anywhere" }}>{name}</span>
            <form method="post" action="/api/auth/logout">
              <button type="submit" className="btn small ghost block">Sign out</button>
            </form>
          </div>
        </details>
      </div>
    </header>
  );
}
