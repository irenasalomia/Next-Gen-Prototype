"use client";

import { useRouter } from "next/navigation";
import { LANG_COOKIE } from "@/lib/i18n";
import { useT } from "./LangProvider";

/** EN | RO in the header. The choice is kept in a cookie for a year. */
export default function LangSwitch() {
  const { lang } = useT();
  const router = useRouter();
  function set(l: "en" | "ro") {
    document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }
  return (
    <div className="lang-switch" role="group" aria-label="Language / Limbă">
      <button type="button" aria-pressed={lang === "en"} onClick={() => set("en")} lang="en">EN</button>
      <button type="button" aria-pressed={lang === "ro"} onClick={() => set("ro")} lang="ro">RO</button>
    </div>
  );
}
