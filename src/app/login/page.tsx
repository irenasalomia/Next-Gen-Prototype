import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/session";
import AuthShell from "@/components/AuthShell";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in", robots: { index: false } };

// Fan sign-in only. Organisers have their own page at /org/login.
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; email?: string }> }) {
  const { next, email } = await searchParams;
  const dest = safeNextPath(next, "/tickets");
  const user = await currentUser();
  if (user) redirect(user.isOrganiser ? "/org/insights" : dest);

  return (
    <AuthShell title="Your tickets, all in one place." text="Buy, transfer and keep every ticket safe on any device.">
      <LoginForm role="fan" next={dest.startsWith("/org") ? "/tickets" : dest} initialEmail={email ?? ""} />
    </AuthShell>
  );
}
