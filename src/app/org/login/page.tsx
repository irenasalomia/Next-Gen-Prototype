import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/session";
import AuthShell from "@/components/AuthShell";
import LoginForm from "../../login/LoginForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Organiser sign in", robots: { index: false } };

// Organiser sign-in only. Fan accounts can't sign in here.
export default async function OrgLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const requested = safeNextPath(next, "/org/insights");
  const dest = requested.startsWith("/org") ? requested : "/org/insights";
  const user = await currentUser();
  if (user?.isOrganiser) redirect(dest);

  return (
    <AuthShell title="Sell out. Stay in control." text="Create events in minutes and watch every sale live.">
      <div className="stack" style={{ width: "100%", maxWidth: 420 }}>
        {user && (
          <p className="notice" style={{ margin: 0 }}>
            You're signed in with a fan account. Organiser accounts use their own email, so signing in here replaces that session.
          </p>
        )}
        <LoginForm role="organiser" next={dest} initialEmail="" />
        <p className="small muted" style={{ margin: 0 }}>Gate staff: <a href="/gate/login">unlock a scanner</a>.</p>
      </div>
    </AuthShell>
  );
}
