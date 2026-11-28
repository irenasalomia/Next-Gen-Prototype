import { requireOrganiser } from "@/lib/auth";
import OrgNav from "../../OrgNav";
import CreateEventForm from "./CreateEventForm";
import VerifyOrganiser from "../../VerifyOrganiser";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create an event", robots: { index: false } };

export default async function NewEventPage() {
  const user = await requireOrganiser("/org/events/new");
  return (
    <div className="org">
      <OrgNav current="create" name={user.name ?? user.email} />
      <main className="org-main">
        {user.verified ? (
          <>
            <h1 className="display">Create an event</h1>
            <p className="muted" style={{ marginTop: 0 }}>Describe it in one sentence. We fill in the rest, you check it, you publish.</p>
            <CreateEventForm />
          </>
        ) : (
          <VerifyOrganiser email={user.email} />
        )}
      </main>
    </div>
  );
}
