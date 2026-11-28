import { requirePageRole } from "@/lib/auth";
import EventForm from "./EventForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "New event", robots: { index: false } };

export default async function NewEventPage() {
  await requirePageRole(["admin"], "/admin/events/new");
  return (
    <>
      <p><a href="/admin">← Admin</a></p>
      <h1>New event</h1>
      <EventForm />
    </>
  );
}
