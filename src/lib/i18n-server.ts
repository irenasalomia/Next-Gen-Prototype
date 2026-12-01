// Server side of the language switch: reads the eps_lang cookie once per request.
import { cache } from "react";
import { cookies } from "next/headers";
import { LANG_COOKIE, tr, type Lang } from "./i18n";

export const getLang = cache(async (): Promise<Lang> => ((await cookies()).get(LANG_COOKIE)?.value === "ro" ? "ro" : "en"));

export async function getT() {
  const lang = await getLang();
  return { lang, t: (s: string, vars?: Record<string, string | number>) => tr(lang, s, vars) };
}
