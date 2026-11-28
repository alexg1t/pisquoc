import { en, enErrors, type Key } from "./en";

// Traducción estilo gettext: el texto en español es la clave; `en` tiene su traducción.
// `translate()` solo acepta claves de `en`, así un texto sin traducir no compila.
// Sin "use client": lo usan tanto el servidor (layout) como el cliente.

export type Lang = "es" | "en";
export type Vars = Record<string, string | number>;

const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? "")) : s);

export const translate = (lang: Lang, key: Key, vars?: Vars) => fill(lang === "en" ? en[key] : key, vars);

/** Mensajes de la API (vienen en español): por texto exacto, luego por código, luego el original. */
export function translateError(lang: Lang, message: string | undefined, code: string | undefined): string {
  if (!message) return translate(lang, "Algo salió mal");
  if (lang === "es") return message;
  return (en as Record<string, string>)[message] ?? (code && enErrors[code]) ?? message;
}
