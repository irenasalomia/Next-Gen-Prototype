import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/session";
import AuthShell from "@/components/AuthShell";
import LoginForm from "./LoginForm";
import { getT } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; email?: string; as?: string }> }) {
  const { next, email, as } = await searchParams;
  const user = await currentUser();
  if (user) redirect(user.isOrganiser ? "/org/insights" : safeNextPath(next, "/"));

  const { t } = await getT();
  const organiser = as === "organiser";
  const fanNext = safeNextPath(next, "/");
  return (
    <AuthShell
      title={organiser ? t("Sell out. Stay in control.") : t("Your tickets, all in one place.")}
      text={organiser ? t("Create events in minutes and watch every sale live.") : t("Buy, transfer and keep every ticket safe on any device.")}
    >
      <LoginForm initialRole={organiser ? "organiser" : "fan"} fanNext={fanNext.startsWith("/org") ? "/" : fanNext} initialEmail={email ?? ""} />
    </AuthShell>
  );
}
