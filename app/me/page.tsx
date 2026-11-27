"use client";

import { KycModal } from "@pollar/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Money, StatusBadge } from "@/components/missions/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSession } from "@/components/providers/session";
import { sb } from "@/lib/supabase/browser";
import { q } from "@/lib/missions/hooks";
import type { Mission, MissionEvent } from "@/lib/missions/types";

type Me = {
  feed: Mission[];
  donations: MissionEvent[];
  settled: { related_event_id: string; type: string; status: string }[];
  piloting: Mission[];
  created: Mission[];
};

const KYC_LABEL: Record<string, string> = {
  none: "Sin verificar",
  pending: "En revisión",
  approved: "Verificada",
  simulated_approved: "Verificada (simulado)",
  rejected: "Rechazada",
};

export default function MePage() {
  const s = useSession();
  const [me, setMe] = useState<Me | null>(null);
  const [kycOpen, setKycOpen] = useState(false);
  const [targets, setTargets] = useState<Mission[]>([]);

  const load = useCallback(async () => {
    if (!s.profile) return;
    try {
      setMe(await s.authFetch<Me>("/api/me"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, [s]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga al montar; el setState ocurre tras el await
    void load();
    void q().from("missions").select("*").eq("status", "funding").then(({ data }) => setTargets((data ?? []) as Mission[]));
  }, [load]);

  if (!s.profile) return <p className="text-muted-foreground">Inicia sesión para ver tu cuenta.</p>;
  const p = s.profile;

  async function call(url: string, json: unknown, ok: string) {
    try {
      await s.authFetch(url, { method: "POST", json });
      toast.success(ok);
      await s.refresh();
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function uploadLicense(file: File) {
    try {
      const up = await s.authFetch<{ path: string; token: string }>("/api/profile/license", { method: "PUT", json: { mime: file.type, size: file.size } });
      const { error } = await sb().storage.from("licenses").uploadToSignedUrl(up.path, up.token, file, { contentType: file.type });
      if (error) throw new Error("No se pudo subir la licencia");
      await call("/api/profile/license", { path: up.path }, "Licencia enviada para revisión");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const settledIds = new Set((me?.settled ?? []).map((x) => x.related_event_id));
  const missionById = new Map([...(me?.feed ?? [])].map((m) => [m.id, m]));

  return (
    <div className="space-y-10">
      <header className="space-y-1">
        <h1 className="font-display text-3xl">Hola, {p.display_name}</h1>
        <p className="font-mono text-xs text-muted-foreground">Tu cuenta: {p.solana_address}</p>
        <Link href={`/profiles/${p.id}`} className="text-sm underline">
          Ver mi perfil público
        </Link>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 className="font-medium">Verificación de identidad</h2>
          <p className="text-sm">Estado: {KYC_LABEL[p.kyc_status]}</p>
          {["none", "rejected"].includes(p.kyc_status) && (
            <div className="flex flex-wrap gap-2">
              {s.mode === "pollar" && (
                <Button size="sm" onClick={() => setKycOpen(true)}>
                  Verificar con Pollar
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => call("/api/profile/kyc/start?mode=simulated", {}, "Solicitud enviada: un admin la revisará")}>
                Solicitar verificación (simulada)
              </Button>
            </div>
          )}
          {kycOpen && (
            <KycModal
              country="PE"
              level="basic"
              onClose={() => setKycOpen(false)}
              onApproved={() => call("/api/profile/kyc/start?mode=pollar", {}, "Identidad verificada")}
            />
          )}
        </div>
        <div className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 className="font-medium">Licencia de piloto</h2>
          <p className="text-sm">Estado: {{ none: "Sin licencia", pending: "En revisión", verified: "Verificada", rejected: "Rechazada" }[p.license_status]}</p>
          {p.license_status !== "verified" && (
            <Input type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => e.target.files?.[0] && uploadLicense(e.target.files[0])} aria-label="Subir licencia" />
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl">Mis donaciones</h2>
        {(me?.donations ?? []).length === 0 && <p className="text-sm text-muted-foreground">Todavía no donaste.</p>}
        <ul className="space-y-2">
          {(me?.donations ?? []).map((d) => {
            const m = missionById.get(d.mission_id);
            const settleable = m && ["funding_failed", "partial"].includes(m.status) && d.status === "confirmed" && !settledIds.has(d.id);
            const nearby = targets.filter((t) => t.id !== d.mission_id);
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 text-sm">
                <span>
                  <Money v={d.amount_usdc} /> a{" "}
                  <Link className="underline" href={`/missions/${d.mission_id}`}>
                    {m?.title ?? "misión"}
                  </Link>{" "}
                  {m && <StatusBadge status={m.status} />}
                </span>
                {settleable && (
                  <span className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => call(`/api/donations/${d.id}/settle`, { choice: "refund" }, "Reembolso enviado")}>
                      Reembolsar mi parte
                    </Button>
                    {nearby.length > 0 && (
                      <select
                        className="rounded-md border border-input bg-background px-2 text-sm"
                        defaultValue=""
                        onChange={(e) => e.target.value && call(`/api/donations/${d.id}/settle`, { choice: "reassign", targetMissionId: e.target.value }, "Tu aporte pasó a la otra misión")}
                        aria-label="Pasar a otra misión"
                      >
                        <option value="">Pasar a otra misión…</option>
                        {nearby.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl">Mi feed</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {(me?.feed ?? []).map((m) => (
            <li key={m.id} className="rounded-lg border border-border bg-card p-3">
              <Link className="font-medium hover:underline" href={`/missions/${m.id}`}>
                {m.title}
              </Link>
              <div className="mt-1">
                <StatusBadge status={m.status} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      {(me?.piloting ?? []).some((m) => BigInt(m.paid_usdc) > 0n) && (
        <section className="space-y-3">
          <h2 className="font-display text-2xl">Cobros</h2>
          {(me?.piloting ?? [])
            .filter((m) => BigInt(m.paid_usdc) > 0n)
            .map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3 text-sm">
                <span>
                  <Money v={m.paid_usdc} /> por {m.title}
                </span>
                <span className="flex gap-2">
                  {(["yape", "bcp"] as const).map((dest) => (
                    <Button key={dest} size="sm" variant="outline" onClick={() => call("/api/withdrawals", { amountUsdc: m.paid_usdc, destination: dest, missionId: m.id }, "Retiro registrado (simulado)")}>
                      Retirar a {dest === "yape" ? "Yape" : "BCP"} <span className="ml-1 text-[10px] uppercase">simulado</span>
                    </Button>
                  ))}
                </span>
              </div>
            ))}
        </section>
      )}
    </div>
  );
}
