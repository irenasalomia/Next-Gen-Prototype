import Link from "next/link";
import { requireOrganiser } from "@/lib/auth";
import { myEvents } from "@/lib/org";
import OrgNav from "../OrgNav";
import InsightsClient from "./InsightsClient";
import VerifyOrganiser from "../VerifyOrganiser";
import RushSimulator from "./RushSimulator";
import { latestRushFor, rushStats } from "@/lib/rush";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live insights", robots: { index: false } };

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  const user = await requireOrganiser("/org/insights");
  const events = user.verified ? await myEvents(user.id) : [];
  const { event } = await searchParams;
  const selected = events.find((e) => e.id === event) ?? events.find((e) => !e.sandbox) ?? events[0];
  const lastRush = selected && !selected.sandbox ? await latestRushFor(selected.id) : null;
  const rush = lastRush ? await rushStats(lastRush) : selected?.sandbox ? await rushStats(selected.id) : null;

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
          <div className="stack" style={{ gap: 24 }}>
            {selected.sandbox && (
              <p className="notice" style={{ margin: 0 }}>
                This is a <strong>rush test</strong>: a hidden copy filled by simulated fans. Fans never see it, and its numbers don&apos;t count.
              </p>
            )}
            <InsightsClient
              key={selected.id}
              events={events.map((e) => ({ ...e, startsAt: new Date(e.startsAt).toISOString() }))}
              selectedId={selected.id}
            />
            <RushSimulator key={`rush-${selected.id}`} sourceEventId={selected.sandbox ? rush?.sourceEventId ?? null : selected.id}
              sourceName={selected.name.replace(/^Rush test · /, "")} initial={rush} />
          </div>
        )}
      </main>
    </div>
  );
}
