import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tickets",
  description: "Secure, fan-first ticketing prototype",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <a href="/" className="brand">Tickets</a>
        </header>
        <main className="container">{children}</main>
        <footer className="site-footer">Prototype · payments in Stripe test mode</footer>
      </body>
    </html>
  );
}
