"use client";

import { BadgeCheck, CloudRainWind, Coins, ExternalLink, MapPinned, PlaneTakeoff, Receipt, Scale, Clock } from "lucide-react";
import { useT } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/en";
import { q, usePublic } from "@/lib/missions/hooks";
import type { Mission } from "@/lib/missions/types";
import { formatUsd } from "@/lib/money";
import { cn } from "@/lib/utils";

// Portada para jueces y donantes (docs/superpowers/specs/2026-11-28-landing-el-nino-design.md).

const PROGRAM = process.env.NEXT_PUBLIC_PISQUOC_PROGRAM_ID || "TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw";

type ClimateStatus = {
  number: string;
  issued_on: string;
  status: string;
  summary_es: string;
  summary_en: string;
  next_on: string | null;
  url: string;
};

// Nombres oficiales de los estados del sistema de alerta del ENFEN; en inglés se muestra la traducción y el original.
const STATUS_EN: Record<string, string> = {
  "alerta de el niño costero": "Coastal El Niño Alert",
  "vigilancia de el niño costero": "Coastal El Niño Watch",
  "alerta de la niña costera": "Coastal La Niña Alert",
  "vigilancia de la niña costera": "Coastal La Niña Watch",
  "no activo": "Not active",
};

/** Franja con el estado oficial de El Niño (ENFEN). Se actualiza sola desde el cron; nunca sale vacía (hay semilla). */
export function ElNinoBanner() {
  const { t, lang, locale } = useT();
  const s = usePublic<ClimateStatus | null>(
    () => q().from("climate_status").select("*").order("issued_on", { ascending: false }).limit(1).maybeSingle(),
    [],
    600_000,
  );
  const c = s.data;
  if (!c) return null;
  const level = /alerta/i.test(c.status) ? "alert" : /vigilancia/i.test(c.status) ? "watch" : "none";
  const date = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
  return (
    <section
      aria-label={t("Estado de El Niño")}
      className={cn(
        "flex flex-wrap items-start gap-x-4 gap-y-2 rounded-xl border p-4 text-sm",
        level === "alert" && "border-orange-300 bg-orange-50 text-orange-950",
        level === "watch" && "border-amber-300 bg-amber-50 text-amber-950",
        level === "none" && "border-border bg-card",
      )}
    >
      <CloudRainWind className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        <p>
          <span className="font-semibold">
            {t("ENFEN, hoy:")}{" "}
            {lang === "en" && STATUS_EN[c.status.trim().toLowerCase()] ? `${STATUS_EN[c.status.trim().toLowerCase()]} (${c.status})` : c.status}
          </span>
          <span className="text-muted-foreground">
            {" "}
            · {t("Comunicado oficial N.° {n}, {date}", { n: c.number, date: date(c.issued_on) })}
          </span>
        </p>
        <p>{lang === "en" ? c.summary_en : c.summary_es}</p>
      </div>
      <a className="inline-flex shrink-0 items-center gap-1 underline underline-offset-2" href={c.url} target="_blank" rel="noreferrer">
        {t("Ver comunicados del ENFEN")} <ExternalLink className="size-3.5" aria-hidden />
      </a>
    </section>
  );
}

const FACTS: { value: Key; label: Key; source: string; href: string; asOf: Key }[] = [
  {
    value: "1,1 millones",
    label: "de personas afectadas por El Niño costero de 2017 (231 874 damnificados y 143 fallecidos)",
    source: "SINPAD/INDECI · OPS",
    href: "https://www.paho.org/es/peru/emergencia-por-impacto-fenomeno-nino-costero-peru-2017",
    asOf: "al 17 de mayo de 2017",
  },
  {
    value: "7 056",
    label: "emergencias por lluvias en una sola temporada (2024-2025): 112 310 damnificados y 94 fallecidos",
    source: "COEN-INDECI",
    href: "https://www.exitosanoticias.pe/actualidad/lluvias-peru-dejan-mas-112-mil-afectados-94-fallecidos-miles-viviendas-danadas-n148366/amp",
    asOf: "al 31 de marzo de 2025",
  },
];

/** El problema: cifras fijas con fuente y fecha, más El Niño de hoy (la franja de arriba). */
export function ProblemSection() {
  const { t } = useT();
  return (
    <section className="space-y-4">
      <div className="max-w-prose space-y-2">
        <h2 className="font-display text-2xl">{t("El problema")}</h2>
        <p className="text-muted-foreground">
          {t("Cada temporada de lluvias, los huaicos, inundaciones y deslizamientos golpean a las mismas comunidades. Hay pilotos de dron dispuestos a volar, pero nadie financia cada vuelo ni muestra qué produjo el dinero.")}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {FACTS.map((f) => (
          <figure key={f.value} className="space-y-2 rounded-xl border border-border bg-card p-4">
            <p className="font-display text-3xl">{t(f.value)}</p>
            <p className="text-sm">{t(f.label)}</p>
            <figcaption className="text-xs text-muted-foreground">
              <a className="underline underline-offset-2" href={f.href} target="_blank" rel="noreferrer">
                {f.source}
              </a>
              , {t(f.asOf)}
            </figcaption>
          </figure>
        ))}
        <figure className="space-y-2 rounded-xl border border-orange-300 bg-orange-50 p-4 text-orange-950">
          <p className="font-display text-3xl">{t("Ahora")}</p>
          <p className="text-sm">{t("El Niño costero de 2026 sigue activo, con magnitud extraordinaria prevista hasta febrero de 2027 y lluvias por encima de lo normal.")}</p>
          <figcaption className="text-xs">{t("ENFEN, estado de alerta vigente (arriba)")}</figcaption>
        </figure>
      </div>
    </section>
  );
}

const STEPS: { icon: typeof MapPinned; title: Key; text: Key }[] = [
  { icon: MapPinned, title: "1. Crear y pagar", text: "El creador dibuja el área o parte de una alerta oficial, y paga el vuelo completo en USDC a un depósito en garantía." },
  { icon: PlaneTakeoff, title: "2. Un piloto vuela", text: "Un piloto con identidad verificada y el dron adecuado toma la misión y descarga el plan de vuelo para su dron." },
  { icon: BadgeCheck, title: "3. Entrega y aprobación", text: "La huella de las imágenes queda registrada onchain. El creador aprueba; si no responde en 72 h, se aprueba sola." },
  { icon: Coins, title: "4. Pago verificable", text: "El programa paga al piloto o devuelve el dinero a quien lo puso. Cada paso tiene su transacción pública." },
];

export function HowItWorks() {
  const { t } = useT();
  return (
    <section className="space-y-4">
      <h2 className="font-display text-2xl">{t("Cómo funciona")}</h2>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="space-y-2 rounded-xl border border-border bg-card p-4">
            <Icon className="size-6 text-primary" aria-hidden />
            <p className="font-medium">{t(title)}</p>
            <p className="text-sm text-muted-foreground">{t(text)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const GUARANTEES: { icon: typeof Scale; text: Key }[] = [
  { icon: Scale, text: "El dinero solo puede ir al piloto asignado o volver a quien lo puso." },
  { icon: Clock, text: "Los plazos los impone el reloj de Solana y cualquiera puede ejecutarlos." },
  { icon: Receipt, text: "Cada movimiento enlaza a su transacción en el registro público." },
];

/** Cifras en vivo desde `missions` (refleja la cadena) y garantías del programa. */
export function VerifiableSection({ missions }: { missions: Mission[] | null }) {
  const { t } = useT();
  const all = missions ?? [];
  const escrow = all.reduce((s, m) => s + BigInt(m.funded_usdc) - BigInt(m.paid_usdc) - BigInt(m.refunded_usdc), 0n);
  const paid = all.reduce((s, m) => s + BigInt(m.paid_usdc), 0n);
  const paidCount = all.filter((m) => m.status === "paid").length;
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-2xl">{t("Verificable en Solana")}</h2>
        <a
          className="inline-flex items-center gap-1 text-sm underline underline-offset-2"
          href={`https://explorer.solana.com/address/${PROGRAM}?cluster=devnet`}
          target="_blank"
          rel="noreferrer"
        >
          {t("Ver el programa en el explorer")} <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </div>
      <dl className="grid grid-cols-3 gap-3 text-center">
        {(
          [
            ["En depósito ahora", missions ? formatUsd(escrow) : "—"],
            ["Pagado a pilotos", missions ? formatUsd(paid) : "—"],
            ["Misiones pagadas", missions ? paidCount : "—"],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-xl bg-background p-3">
            <dt className="text-xs text-muted-foreground">{t(k)}</dt>
            <dd className="font-display text-2xl tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <ul className="grid gap-2 sm:grid-cols-3">
        {GUARANTEES.map(({ icon: Icon, text }) => (
          <li key={text} className="flex gap-2 text-sm">
            <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            {t(text)}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t("Red de pruebas (devnet): USDC sin valor real.")}</p>
    </section>
  );
}
