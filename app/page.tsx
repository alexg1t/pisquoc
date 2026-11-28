"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { MissionsMap } from "@/components/map";
import { PayBar, StatusBadge, TypeBadge } from "@/components/missions/bits";
import { buttonVariants } from "@/components/ui/button";
import { q, usePublic } from "@/lib/missions/hooks";
import { STATUS_LABEL, TYPE_LABEL } from "@/lib/missions/labels";
import { neverFunded, type Alert, type Mission } from "@/lib/missions/types";

export default function Home() {
  const router = useRouter();
  const [status, setStatus] = useState<string>("");
  const [type, setType] = useState<string>("");
  const missions = usePublic<Mission[]>(() => q().from("missions").select("*").order("created_at", { ascending: false }).limit(200), [], 15_000);
  const alerts = usePublic<Alert[]>(() => q().from("alerts").select("*").order("fetched_at", { ascending: false }).limit(100), []);

  const list = useMemo(
    () => (missions.data ?? []).filter((m) => !neverFunded(m) && (!status || m.status === status) && (!type || m.type === type)),
    [missions.data, status, type],
  );
  const unlocated = (alerts.data ?? []).filter((a) => a.lat == null);
  const createFrom = (a: Alert) => router.push(`/missions/new?alertId=${a.id}`);

  return (
    <div className="space-y-10">
      <section className="grid gap-6 md:grid-cols-[1.1fr_1fr] md:items-end">
        <div className="space-y-4">
          <p className="text-sm font-medium uppercase tracking-widest text-primary">Gestión del riesgo de desastres · Perú</p>
          <h1 className="font-display text-4xl leading-[1.05] sm:text-5xl">
            Ojos en el cielo para las comunidades en riesgo.
          </h1>
          <p className="max-w-prose text-lg text-muted-foreground">
            Pide vuelos de dron antes y después de un huaico, una inundación o un deslizamiento. Quien crea la misión paga el
            vuelo; cualquiera puede sumar un bono para el piloto. Cada sol queda verificable hasta el vuelo que pagó.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/missions/new" className={buttonVariants({ size: "lg" })}>
              Crear una misión
            </Link>
            <Link href="/me" className={buttonVariants({ size: "lg", variant: "outline" })}>
              Vuelo o quiero donar
            </Link>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-3 text-center">
          {[
            ["Misiones", missions.data ? list.length : "—"],
            ["Alertas oficiales", alerts.data?.length ?? "—"],
            ["Pagadas", missions.data?.filter((m) => m.status === "paid").length ?? "—"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl border border-border bg-card p-4">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="font-display text-3xl">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-2xl">Mapa de misiones y alertas</h2>
          <div className="flex gap-2 text-sm">
            <select className="rounded-md border border-input bg-card px-2 py-1.5" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrar por estado">
              <option value="">Todos los estados</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select className="rounded-md border border-input bg-card px-2 py-1.5" value={type} onChange={(e) => setType(e.target.value)} aria-label="Filtrar por tipo">
              <option value="">Todos los tipos</option>
              {Object.entries(TYPE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
        {missions.error && <p className="rounded-lg bg-muted p-3 text-sm">{missions.error}</p>}
        <div className="overflow-hidden rounded-xl border border-border">
          <MissionsMap missions={list} alerts={alerts.data ?? []} onAlert={createFrom} />
        </div>
        <p className="text-xs text-muted-foreground">
          Los círculos punteados son alertas oficiales (SENAMHI, INDECI, CENEPRED). Ábrelos para crear una misión en esa zona.
        </p>
        {unlocated.length > 0 && (
          <details className="rounded-lg border border-border bg-card p-3 text-sm">
            <summary className="cursor-pointer font-medium">{unlocated.length} alertas sin ubicación en el mapa</summary>
            <ul className="mt-2 space-y-1">
              {unlocated.map((a) => (
                <li key={a.id}>
                  {a.hazard} · {a.source.toUpperCase()} · leída {new Date(a.fetched_at).toLocaleString("es-PE")} ·{" "}
                  <a className="underline" href={a.url} target="_blank" rel="noreferrer">
                    fuente
                  </a>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl">Misiones</h2>
        {list.length === 0 && !missions.error && (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">
            Todavía no hay misiones con estos filtros. <Link className="underline" href="/missions/new">Crea la primera</Link>.
          </p>
        )}
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((m) => (
            <li key={m.id}>
              <Link href={`/missions/${m.id}`} className="block h-full space-y-3 rounded-xl border border-border bg-card p-4 transition hover:border-primary/50 hover:shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <TypeBadge type={m.type} demo={m.demo} />
                  <StatusBadge status={m.status} />
                </div>
                <h3 className="font-medium leading-snug">{m.title}</h3>
                <p className="text-xs text-muted-foreground">{m.hectares} ha</p>
                <PayBar m={m} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
