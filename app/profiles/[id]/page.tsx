"use client";

import { use } from "react";
import { q, usePublic } from "@/lib/missions/hooks";

type PublicProfile = { id: string; display_name: string; license_status: string; flights: number; hectares: number; on_time_pct: number | null };

export default function ProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const p = usePublic<PublicProfile>(() => q().from("public_profiles").select("*").eq("id", id).single(), [id]);
  if (!p.data) return <div className="h-40 animate-pulse rounded-xl bg-muted" />;
  const d = p.data;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-display text-3xl">
        {d.display_name}
        {d.license_status === "verified" && (
          <span className="ml-3 align-middle rounded-full bg-primary/15 px-3 py-1 text-sm font-medium text-primary">Licencia verificada</span>
        )}
      </h1>
      <dl className="grid grid-cols-3 gap-3 text-center">
        {[
          ["Vuelos completados", d.flights],
          ["Hectáreas mapeadas", Number(d.hectares).toLocaleString("es-PE")],
          ["Entregas a tiempo", d.on_time_pct == null ? "—" : `${d.on_time_pct} %`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-border bg-card p-4">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="font-display text-3xl">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
