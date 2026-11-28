// Email sending. With RESEND_API_KEY and EMAIL_FROM set, mail goes out through
// Resend's HTTP API (no SDK needed). Without them the app runs in demo mode:
// nothing is sent, and screens that depend on an email show the code or link instead.
export const emailEnabled = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function sendEmail(to: string, subject: string, lines: string[], link?: { url: string; label: string }) {
  if (!emailEnabled()) {
    console.log(`[demo email] to=${to} subject="${subject}"${link ? ` link=${link.url}` : ""}`);
    return false;
  }
  const html =
    `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5">` +
    lines.map((l) => `<p>${escape(l)}</p>`).join("") +
    (link ? `<p><a href="${escape(link.url)}">${escape(link.label)}</a></p>` : "") +
    `</div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, html }),
  });
  if (!res.ok) console.error("Email failed", res.status, await res.text().catch(() => ""));
  return res.ok;
}

export function appUrl(req?: Request): string {
  return process.env.APP_URL ?? (req ? new URL(req.url).origin : "http://localhost:3000");
}
