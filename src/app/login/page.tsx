import { safeNextPath } from "@/lib/session";

export const metadata = { title: "Staff login", robots: { index: false } };

const ERRORS: Record<string, string> = {
  wrong: "That password isn't right.",
  slow: "Too many attempts. Wait a minute and try again.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  return (
    <>
      <h1>Staff login</h1>
      <p className="muted">Organisers use the admin password; gate staff use the gate password.</p>
      <form method="post" action="/api/auth/login" className="card">
        <input type="hidden" name="next" value={safeNextPath(next, "")} />
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required autoComplete="current-password" autoFocus />
        <button type="submit">Log in</button>
        {error && ERRORS[error] && <p className="error" role="alert">{ERRORS[error]}</p>}
      </form>
    </>
  );
}
