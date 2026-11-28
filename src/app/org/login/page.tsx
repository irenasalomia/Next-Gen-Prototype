import { redirect } from "next/navigation";

// Organisers sign in on the shared sign-in page, with "I'm an organiser" pre-selected.
export default function OrgLogin() {
  redirect("/login?as=organiser");
}
