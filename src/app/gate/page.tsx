import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser, hasGateSession } from "@/lib/auth";
import { pool } from "@/lib/db";
import { myEvents } from "@/lib/org";
import Scanner from "./Scanner";

export const dynamic = "force-dynamic";
export const metadata = { title: "Gate scanner", robots: { index: false } };

// Gate staff unlock a device with the gate password; organisers can scan their own events.
export default async function GatePage() {
  const [gate, user] = await Promise.all([hasGateSession(), currentUser()]);
  if (!gate && !(user?.isOrganiser && user.verified)) redirect("/gate/login");

  let events: { id: string; name: string }[];
  if (gate) {
    const { rows } = await pool.query(`SELECT id, name FROM events WHERE status <> 'draft' ORDER BY starts_at`);
    events = rows;
  } else {
    events = (await myEvents(user!.id)).filter((e) => e.status !== "draft").map((e) => ({ id: e.id, name: e.name }));
  }

  return (
    <main className="wrap page" style={{ maxWidth: 560 }}>
      <div className="row">
        <h1 className="display" style={{ fontSize: 40 }}>Gate scanner</h1>
        <form method="post" action="/api/auth/logout"><button type="submit" className="linkbtn">Lock</button></form>
      </div>
      {user?.isOrganiser && <p><Link href="/org/insights">← Back to insights</Link></p>}
      {events.length === 0 ? <p className="muted">No events to scan yet.</p> : <Scanner events={events} />}
    </main>
  );
}
