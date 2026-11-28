import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/session";
import LoginForm from "./LoginForm";
import { Sunset } from "@/components/SiteHeader";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({
  searchParams,
}: { searchParams: Promise<{ next?: string; role?: string; email?: string }> }) {
  const { next, role, email } = await searchParams;
  const asOrganiser = role === "organiser";
  const dest = safeNextPath(next, asOrganiser ? "/org/insights" : "/tickets");
  const user = await currentUser();
  if (user && (!asOrganiser || user.isOrganiser)) redirect(dest);

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexWrap: "wrap" }}>
      <section className="hero" style={{ flex: "1 1 420px", minHeight: 320, padding: 40, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <Sunset />
        <Link href="/" className="brand" style={{ position: "relative", color: "var(--accent-ink)" }}>EPS</Link>
        <div style={{ position: "relative", maxWidth: 440 }}>
          <h2 className="display" style={{ fontSize: 52, margin: 0 }}>{asOrganiser ? "Sell out. Stay in control." : "Your tickets, all in one place."}</h2>
          <p style={{ fontWeight: 500 }}>{asOrganiser ? "Create events in minutes and watch every sale live." : "Buy, transfer and keep every ticket safe on any device."}</p>
        </div>
      </section>
      <main style={{ flex: "1 1 420px", display: "flex", alignItems: "center", justifyContent: "center", padding: "48px 24px" }}>
        <LoginForm next={dest} initialRole={asOrganiser ? "organiser" : "fan"} initialEmail={email ?? ""} />
      </main>
    </div>
  );
}
