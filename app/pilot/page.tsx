"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Countdown, Money, StatusBadge, TypeBadge } from "@/components/missions/bits";
import { DeliveryUploader } from "@/components/missions/DeliveryUploader";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/providers/session";
import { q, usePublic } from "@/lib/missions/hooks";
import { activeDeadline, type Mission } from "@/lib/missions/types";

export default function PilotPage() {
  const s = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const available = usePublic<Mission[]>(() => q().from("missions").select("*").eq("status", "available").order("created_at", { ascending: false }), [], 10_000);
  const mine = usePublic<Mission[]>(
    () => q().from("missions").select("*").eq("pilot_id", s.profile?.id ?? "00000000-0000-0000-0000-000000000000").order("updated_at", { ascending: false }),
    [s.profile?.id],
    10_000,
  );

  async function take(m: Mission) {
    setBusy(m.id);
    try {
      await s.authFetch(`/api/missions/${m.id}/take`, { method: "POST", json: {} });
      toast.success("Misión tomada. Tu cuenta regresiva empezó.");
      void available.reload();
      void mine.reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const kycOk = s.profile && ["approved", "simulated_approved"].includes(s.profile.kyc_status);

  return (
    <div className="space-y-10">
      <header className="space-y-2">
        <h1 className="font-display text-3xl">Panel del piloto</h1>
        <p className="max-w-prose text-muted-foreground">
          Toma una misión financiada, vuela dentro de 12 h y entrega. Cobras directo en tu cuenta cuando el creador aprueba, o
          automáticamente a las 72 h.
        </p>
        {s.profile && !kycOk && (
          <p className="rounded-lg bg-accent/30 p-3 text-sm">
            Para volar necesitas verificar tu identidad. <Link className="underline" href="/me">Hazlo en Mi cuenta</Link>.
          </p>
        )}
        {!s.profile && <p className="rounded-lg bg-muted p-3 text-sm">Inicia sesión para tomar misiones.</p>}
      </header>

      <section className="space-y-4">
        <h2 className="font-display text-2xl">Mis misiones</h2>
        {(mine.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Aún no tienes misiones asignadas.</p>}
        {(mine.data ?? []).map((m) => {
          const dl = activeDeadline(m);
          const part = m.status === "processing_ortho" ? "ortho" : m.status === "in_flight" ? m.current_part : null;
          return (
            <article key={m.id} className="space-y-3 rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/missions/${m.id}`} className="font-medium hover:underline">
                  {m.title}
                </Link>
                <StatusBadge status={m.status} />
              </div>
              {dl && <Countdown at={dl.at} label={dl.label} />}
              {part && <DeliveryUploader m={m} part={part} onDone={() => void mine.reload()} />}
            </article>
          );
        })}
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-2xl">Misiones disponibles</h2>
        {(available.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">No hay misiones financiadas esperando piloto en este momento.</p>}
        <ul className="grid gap-4 sm:grid-cols-2">
          {(available.data ?? []).map((m) => (
            <li key={m.id} className="space-y-3 rounded-xl border border-border bg-card p-4">
              <TypeBadge type={m.type} demo={m.demo} />
              <Link href={`/missions/${m.id}`} className="block font-medium hover:underline">
                {m.title}
              </Link>
              <p className="text-sm text-muted-foreground">
                {m.hectares} ha · pago <Money v={m.funded_usdc} />
                {m.requires_license && " · exige licencia"}
              </p>
              <Button disabled={!kycOk || m.creator_id === s.profile?.id || busy === m.id} onClick={() => take(m)}>
                {busy === m.id ? "Tomando…" : "Tomar misión"}
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
