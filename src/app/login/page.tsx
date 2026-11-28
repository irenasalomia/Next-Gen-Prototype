import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/session";
import AuthShell from "@/components/AuthShell";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; email?: string; as?: string }> }) {
  const { next, email, as } = await searchParams;
  const user = await currentUser();
  if (user) redirect(user.isOrganiser ? "/org/insights" : safeNextPath(next, "/tickets"));

  const organiser = as === "organiser";
  const fanNext = safeNextPath(next, "/tickets");
  return (
    <AuthShell
      title={organiser ? "Sell out. Stay in control." : "Your tickets, all in one place."}
      text={organiser ? "Create events in minutes and watch every sale live." : "Buy, transfer and keep every ticket safe on any device."}
    >
      <LoginForm initialRole={organiser ? "organiser" : "fan"} fanNext={fanNext.startsWith("/org") ? "/tickets" : fanNext} initialEmail={email ?? ""} />
    </AuthShell>
  );
}
