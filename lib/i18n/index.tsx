"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { translate, type Lang, type Vars } from "./core";
import type { Key } from "./en";

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void } | null>(null);

export function I18nProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initial);
  const router = useRouter();
  const setLang = useCallback(
    (l: Lang) => {
      document.cookie = `lang=${l}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = l === "en" ? "en" : "es-PE";
      setLangState(l);
      router.refresh(); // el título de la página se arma en el servidor
    },
    [router],
  );
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useT() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useT fuera de I18nProvider");
  const { lang, setLang } = c;
  const t = useCallback((key: Key, vars?: Vars) => translate(lang, key, vars), [lang]);
  return { t, lang, setLang, locale: lang === "en" ? "en-US" : "es-PE" };
}
