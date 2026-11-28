export const metadata = { title: "Unlock scanner", robots: { index: false } };

const ERRORS: Record<string, string> = {
  wrong: "That password isn't right.",
  slow: "Too many attempts. Wait a minute and try again.",
};

export default async function GateLogin({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="wrap page" style={{ maxWidth: 480 }}>
      <h1 className="display" style={{ fontSize: 40 }}>Unlock the scanner</h1>
      <p className="muted">For gate staff. Organisers can also sign in normally and open the scanner from their dashboard.</p>
      <form method="post" action="/api/gate/login" className="card stack">
        <label className="field" htmlFor="password">Gate password</label>
        <input id="password" name="password" type="password" className="input" required autoComplete="current-password" autoFocus />
        <button type="submit" className="btn block">Unlock</button>
        {error && ERRORS[error] && <p className="error" role="alert" style={{ margin: 0 }}>{ERRORS[error]}</p>}
      </form>
    </main>
  );
}
