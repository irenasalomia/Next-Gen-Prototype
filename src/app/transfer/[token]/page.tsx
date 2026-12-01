import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { getTransfer } from "@/lib/inventory";
import { eventDate } from "@/lib/dates";
import SiteHeader, { SiteFooter } from "@/components/SiteHeader";
import AcceptButton from "./AcceptButton";
import { getT } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Accept a ticket", robots: { index: false } };

export default async function TransferPage({ params }: { params: Promise<{ token: string }> }) {
  const { t: tt, lang } = await getT();
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();
  const [t, user] = await Promise.all([getTransfer(token), currentUser()]);
  if (!t) notFound();

  const forMe = user?.email === t.to_email;
  return (
    <>
      <SiteHeader />
      <main className="wrap page" style={{ maxWidth: 640 }}>
        <h1 className="display">{tt("A ticket for you")}</h1>
        <div className="card stack">
          <strong style={{ fontSize: 20 }}>{t.event_name}</strong>
          <span className="muted">{eventDate(t.starts_at, lang)} · {t.venue}{t.city ? `, ${t.city}` : ""}</span>
          <span>{t.type_name}, {tt("in the name of")} <strong>{t.to_name}</strong>{tt(", from")}{" "}{t.from_email}.</span>

          {t.status === "accepted" && <p className="notice">{tt("This ticket has already been accepted.")}{" "}<Link href="/account">{tt("Open my wallet")}</Link></p>}
          {t.status === "cancelled" && <p className="notice">{tt("The sender cancelled this transfer.")}</p>}
          {t.status === "pending" && !user && (
            <Link className="btn" href={`/login?email=${encodeURIComponent(t.to_email)}&next=${encodeURIComponent(`/transfer/${token}`)}`}>
              {tt("Sign in as")}{" "}{t.to_email} to accept
            </Link>
          )}
          {t.status === "pending" && user && !forMe && (
            <p className="notice">{tt("This ticket was sent to {to}, but you're signed in as {me}. Sign out and sign in with that email to accept it.", { to: t.to_email, me: user.email })}</p>
          )}
          {t.status === "pending" && forMe && <AcceptButton token={token} />}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
