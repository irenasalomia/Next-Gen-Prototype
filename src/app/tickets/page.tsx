import { redirect } from "next/navigation";

// Tickets now live in My account → My wallet. Old links (emails) still work.
export default function TicketsPage() {
  redirect("/account");
}
