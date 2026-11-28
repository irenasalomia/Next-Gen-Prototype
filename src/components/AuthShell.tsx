import Link from "next/link";
import { LOGIN_PHOTO } from "@/lib/photos";

/** Two-column sign-in layout: photo on one side, form on the other. Stacks on small screens. */
export default function AuthShell({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexWrap: "wrap" }}>
      <section className="hero hero-photo" style={{ flex: "1 1 min(420px, 100%)", minHeight: 300, padding: "clamp(24px, 4vw, 40px)", display: "flex", flexDirection: "column", justifyContent: "space-between", backgroundImage: `url(${LOGIN_PHOTO})` }}>
        <Link href="/" className="brand" style={{ color: "#F5F5F7" }}>EPS</Link>
        <div style={{ maxWidth: 440 }}>
          <h2 className="display" style={{ fontSize: "clamp(36px, 5vw, 52px)", margin: 0 }}>{title}</h2>
          <p style={{ fontWeight: 500 }}>{text}</p>
        </div>
      </section>
      <main style={{ flex: "1 1 min(420px, 100%)", display: "flex", alignItems: "center", justifyContent: "center", padding: "48px clamp(16px, 4vw, 32px)" }}>
        {children}
      </main>
    </div>
  );
}
