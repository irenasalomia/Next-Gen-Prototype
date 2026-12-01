"use client";

import { createContext, useContext } from "react";
import { tr, type Lang } from "@/lib/i18n";

const LangContext = createContext<Lang>("en");

export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

/** In client components: const { t, lang } = useT(); t("Get tickets") */
export function useT() {
  const lang = useContext(LangContext);
  return { lang, t: (s: string, vars?: Record<string, string | number>) => tr(lang, s, vars) };
}
