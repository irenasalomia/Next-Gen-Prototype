import { requirePageRole } from "@/lib/auth";
import { listAllEvents } from "@/lib/inventory";
import Scanner from "./Scanner";

export const dynamic = "force-dynamic";
export const metadata = { title: "Gate scanner", robots: { index: false } };

export default async function GatePage() {
  const role = await requirePageRole(["gate", "admin"], "/gate");
  const events = (await listAllEvents()).filter((e) => e.status !== "draft");

  return (
    <>
      <div className="row">
        <h1>Gate scanner</h1>
        <form method="post" action="/api/auth/logout">
          <button type="submit" className="link-button">Log out</button>
        </form>
      </div>
      {role === "admin" && <p><a href="/admin">← Back to admin</a></p>}
      <Scanner events={events.map((e) => ({ id: e.id, name: e.name }))} />
    </>
  );
}
