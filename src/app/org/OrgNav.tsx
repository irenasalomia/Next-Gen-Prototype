import Link from "next/link";

export default function OrgNav({ current, name }: { current: "insights" | "create"; name: string }) {
  return (
    <nav aria-label="Organiser" className="org-nav">
      <Link href="/" className="brand" style={{ padding: "6px 10px 14px" }}>
        EPS <span className="small muted" style={{ letterSpacing: "0.04em" }}>ORGANISER</span>
      </Link>
      <Link href="/org/insights" aria-current={current === "insights" ? "page" : undefined}>Insights</Link>
      <Link href="/org/events/new" aria-current={current === "create" ? "page" : undefined}>Create event</Link>
      <Link href="/gate">Gate scanner</Link>
      <Link href="/">Public site</Link>
      <span className="small muted" style={{ padding: "16px 12px 0", overflowWrap: "anywhere" }}>{name}</span>
      <form method="post" action="/api/auth/logout" style={{ padding: "0 4px" }}>
        <button type="submit" className="linkbtn">Sign out</button>
      </form>
    </nav>
  );
}
