import "server-only";
import { cookies, headers } from "next/headers";
import type { Lang } from "./core";

/** Idioma de la petición: la cookie `lang`; si no hay, inglés solo si el navegador lo prefiere sobre el español. */
export async function serverLang(): Promise<Lang> {
  const c = (await cookies()).get("lang")?.value;
  if (c === "en" || c === "es") return c;
  const accept = ((await headers()).get("accept-language") ?? "").toLowerCase();
  const first = accept.split(",")[0]?.trim() ?? "";
  return first.startsWith("en") ? "en" : "es";
}
