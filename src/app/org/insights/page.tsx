import Link from "next/link";
import { requireOrganiser } from "@/lib/auth";
import { myEvents } from "@/lib/org";
import OrgNav from "../OrgNav";
import InsightsClient from "./InsightsClient";
import VerifyOrganiser from "../VerifyOrganiser";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live insights", robots: { index: false } };

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  const user = await requireOrganiser("/org/insights");
  const events = user.verified ? await myEvents(user.id) : [];
  const { event } = await searchParams;
  const selected = events.find((e) => e.id === event) ?? events[0];

  return (
    <div className="org">
      <OrgNav current="insights" name={user.name ?? user.email} />
      <main className="org-main">
        {!user.verified ? (
          <VerifyOrganiser email={user.email} />
        ) : !selected ? (
          <div className="stack" style={{ maxWidth: 560 }}>
            <h1 className="display">No events yet</h1>
            <p className="muted">Create your first event. It takes one sentence.</p>
            <Link href="/org/events/new" className="btn" style={{ alignSelf: "flex-start" }}>Create an event</Link>
          </div>
        ) : (
          <InsightsClient
            key={selected.id}
            events={events.map((e) => ({ ...e, startsAt: new Date(e.startsAt).toISOString() }))}
            selectedId={selected.id}
          />
        )}
      </main>
    </div>
  );
}
