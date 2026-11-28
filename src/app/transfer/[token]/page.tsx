import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { getTransfer } from "@/lib/inventory";
import { eventDate } from "@/lib/dates";
import SiteHeader, { SiteFooter } from "@/components/SiteHeader";
import AcceptButton from "./AcceptButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Accept a ticket", robots: { index: false } };

export default async function TransferPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();
  const [t, user] = await Promise.all([getTransfer(token), currentUser()]);
  if (!t) notFound();

  const forMe = user?.email === t.to_email;
  return (
    <>
      <SiteHeader />
      <main className="wrap page" style={{ maxWidth: 640 }}>
        <h1 className="display">A ticket for you</h1>
        <div className="card stack">
          <strong style={{ fontSize: 20 }}>{t.event_name}</strong>
          <span className="muted">{eventDate(t.starts_at)} · {t.venue}{t.city ? `, ${t.city}` : ""}</span>
          <span>{t.type_name}, in the name of <strong>{t.to_name}</strong>, from {t.from_email}.</span>

          {t.status === "accepted" && <p className="notice">This ticket has already been accepted. <Link href="/tickets">Open my tickets</Link></p>}
          {t.status === "cancelled" && <p className="notice">The sender cancelled this transfer.</p>}
          {t.status === "pending" && !user && (
            <Link className="btn" href={`/login?email=${encodeURIComponent(t.to_email)}&next=${encodeURIComponent(`/transfer/${token}`)}`}>
              Sign in as {t.to_email} to accept
            </Link>
          )}
          {t.status === "pending" && user && !forMe && (
            <p className="notice">This ticket was sent to {t.to_email}, but you're signed in as {user.email}. Sign out and sign in with that email to accept it.</p>
          )}
          {t.status === "pending" && forMe && <AcceptButton token={token} />}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
