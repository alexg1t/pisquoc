"use client";

import { KycModal } from "@pollar/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Countdown, Money, PayBar, StatusBadge } from "@/components/missions/bits";
import { PilotPanel } from "@/components/panels/PilotPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSession } from "@/components/providers/session";
import { sb } from "@/lib/supabase/browser";
import { DRONES } from "@/lib/drones";
import { useT } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/en";
import { q } from "@/lib/missions/hooks";
import { activeDeadline, BONUS_OPEN, type Mission, type MissionEvent } from "@/lib/missions/types";

type Me = {
  feed: Mission[];
  donations: MissionEvent[];
  settled: { related_event_id: string; type: string; status: string }[];
  piloting: Mission[];
  created: Mission[];
};

const KYC_LABEL: Record<string, Key> = {
  none: "Sin verificar",
  pending: "En revisión",
  approved: "Verificada",
  simulated_approved: "Verificada (simulado)",
  rejected: "Rechazada",
};

export default function MePage() {
  const s = useSession();
  const { t } = useT();
  const [me, setMe] = useState<Me | null>(null);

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
  }, [load]);

  if (!s.profile) {
    return (
      <div className="max-w-prose space-y-2">
        <h1 className="font-display text-3xl">{t("Pilotos y donantes")}</h1>
        <p className="text-muted-foreground">
          {t("Inicia sesión para tomar misiones con tu dron y cobrar al entregar, o para sumar bonos a los pilotos de otras misiones. Todo desde un solo panel.")}
        </p>
      </div>
    );
  }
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

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="font-display text-3xl">{t("Hola, {name}", { name: p.display_name ?? "" })}</h1>
        <p className="font-mono text-xs text-muted-foreground">{t("Tu cuenta:")} {p.solana_address}</p>
        <Link href={`/profiles/${p.id}`} className="text-sm underline">
          {t("Ver mi perfil público")}
        </Link>
      </header>

      {p.role === "creator" && <CreatorPanel created={me?.created ?? []} />}
      {p.role === "member" && (
        <Tabs defaultValue="pilotar">
          <TabsList>
            <TabsTrigger value="pilotar">{t("Pilotar")}</TabsTrigger>
            <TabsTrigger value="donar">{t("Donar")}</TabsTrigger>
          </TabsList>
          <TabsContent value="pilotar" className="space-y-10 pt-4">
            <Verification call={call} />
            <MyDrones />
            <PilotPanel kycOk={["approved", "simulated_approved"].includes(p.kyc_status)} />
            <Payouts piloting={me?.piloting ?? []} call={call} />
          </TabsContent>
          <TabsContent value="donar" className="space-y-10 pt-4">
            <Donations me={me} call={call} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

type Call = (url: string, json: unknown, ok: string) => Promise<void>;

/** Drones del piloto: definen qué misiones puede tomar y qué plan de vuelo descarga. */
function MyDrones() {
  const s = useSession();
  const { t } = useT();
  const mine = s.profile!.drones;
  const [busy, setBusy] = useState(false);
  async function toggle(id: string) {
    setBusy(true);
    try {
      const drones = mine.includes(id) ? mine.filter((d) => d !== id) : [...mine, id];
      await s.authFetch("/api/profile/drones", { method: "PUT", json: { drones } });
      await s.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-5">
      <h2 className="font-medium">{t("Mis drones")}</h2>
      <p className="text-xs text-muted-foreground">
        {t("Algunas misiones solo aceptan ciertos drones. El plan de vuelo que descargas depende del dron con el que tomas la misión.")}
      </p>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {DRONES.map((d) => (
          <label key={d.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" disabled={busy} checked={mine.includes(d.id)} onChange={() => toggle(d.id)} />
            {d.name}
          </label>
        ))}
      </div>
    </section>
  );
}

/** Panel del creador: sus misiones, lo que falta pagar y lo que tiene que revisar. */
function CreatorPanel({ created }: { created: Mission[] }) {
  const { t } = useT();
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-2xl">{t("Mis misiones")}</h2>
        <Link href="/missions/new" className="text-sm underline">
          {t("Crear una misión")}
        </Link>
      </div>
      {created.length === 0 && <p className="text-sm text-muted-foreground">{t("Todavía no creaste misiones.")}</p>}
      <ul className="grid gap-4 sm:grid-cols-2">
        {created.map((m) => {
          const dl = activeDeadline(m);
          const note =
            m.status === "funding"
              ? t("Falta tu pago: ábrela para pagar el vuelo y publicarla.")
              : ["in_review", "in_review_ortho"].includes(m.status)
                ? t("Hay una entrega esperando tu revisión.")
                : ["funding_failed", "partial"].includes(m.status) && BigInt(m.funded_usdc) > 0n
                  ? t("Tu pago se devuelve automáticamente.")
                  : m.status === "funding_failed"
                    ? t("No pagaste a tiempo: no se movió dinero.")
                    : null;
          return (
            <li key={m.id} className="space-y-3 rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/missions/${m.id}`} className="font-medium hover:underline">
                  {m.title}
                </Link>
                <StatusBadge status={m.status} />
              </div>
              <PayBar m={m} />
              {dl && <Countdown at={dl.at} label={dl.label} />}
              {note && <p className="rounded-lg bg-muted p-2 text-sm">{note}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Verification({ call }: { call: Call }) {
  const s = useSession();
  const { t } = useT();
  const [kycOpen, setKycOpen] = useState(false);
  const p = s.profile!;

  async function uploadLicense(file: File) {
    try {
      const up = await s.authFetch<{ path: string; token: string }>("/api/profile/license", { method: "PUT", json: { mime: file.type, size: file.size } });
      const { error } = await sb().storage.from("licenses").uploadToSignedUrl(up.path, up.token, file, { contentType: file.type });
      if (error) throw new Error(t("No se pudo subir la licencia"));
      await call("/api/profile/license", { path: up.path }, t("Licencia enviada para revisión"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <section className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="font-medium">{t("Verificación de identidad")}</h2>
        <p className="text-sm">{t("Estado:")} {t(KYC_LABEL[p.kyc_status])}</p>
        <p className="text-xs text-muted-foreground">{t("La necesitas para tomar misiones.")}</p>
        {["none", "rejected"].includes(p.kyc_status) && (
          <div className="flex flex-wrap gap-2">
            {s.mode === "pollar" && (
              <Button size="sm" onClick={() => setKycOpen(true)}>
                {t("Verificar con Pollar")}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => call("/api/profile/kyc/start?mode=simulated", {}, t("Solicitud enviada: un admin la revisará"))}>
              {t("Solicitar verificación (simulada)")}
            </Button>
          </div>
        )}
        {kycOpen && (
          <KycModal
            country="PE"
            level="basic"
            onClose={() => setKycOpen(false)}
            onApproved={() => call("/api/profile/kyc/start?mode=pollar", {}, t("Identidad verificada"))}
          />
        )}
      </div>
      <div className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="font-medium">{t("Licencia de piloto")}</h2>
        <p className="text-sm">{t("Estado:")} {t(({ none: "Sin licencia", pending: "En revisión", verified: "Verificada", rejected: "Rechazada" } as const)[p.license_status]!)}</p>
        {p.license_status !== "verified" && (
          <Input type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => e.target.files?.[0] && uploadLicense(e.target.files[0])} aria-label={t("Subir licencia")} />
        )}
      </div>
    </section>
  );
}

function Payouts({ piloting, call }: { piloting: Mission[]; call: Call }) {
  const { fiatSimulated } = useSession();
  const { t } = useT();
  const paid = piloting.filter((m) => BigInt(m.paid_usdc) > 0n);
  if (!paid.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="font-display text-2xl">{t("Cobros")}</h2>
      {paid.map((m) => (
        <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3 text-sm">
          <span>
            <Money v={m.paid_usdc} /> {t("por")} {m.title}
          </span>
          <span className="flex gap-2">
            {!fiatSimulated && <span className="text-muted-foreground">{t("En tu wallet de Pollar")}</span>}
            {fiatSimulated && (["yape", "bcp"] as const).map((dest) => (
              <Button key={dest} size="sm" variant="outline" onClick={() => call("/api/withdrawals", { amountUsdc: m.paid_usdc, destination: dest, missionId: m.id }, t("Retiro registrado (simulado)"))}>
                {t("Retirar a")} {dest === "yape" ? "Yape" : "BCP"} <span className="ml-1 text-[10px] uppercase">{t("simulado")}</span>
              </Button>
            ))}
          </span>
        </div>
      ))}
    </section>
  );
}

/** Pestaña "Donar": mis bonos (y qué hacer si la misión falló) y el feed de lo que sigo. */
function Donations({ me, call }: { me: Me | null; call: Call }) {
  const s = useSession();
  const { t } = useT();
  const [targets, setTargets] = useState<Mission[]>([]);
  useEffect(() => {
    void q()
      .from("missions")
      .select("*")
      .in("status", BONUS_OPEN)
      .then(({ data }) => setTargets(((data ?? []) as Mission[]).filter((x) => x.pilot_id !== s.profile?.id)));
  }, [s.profile?.id]);

  const settledIds = new Set((me?.settled ?? []).map((x) => x.related_event_id));
  const missionById = new Map([...(me?.feed ?? [])].map((m) => [m.id, m]));

  return (
    <>
      <section className="space-y-3">
        <h2 className="font-display text-2xl">{t("Mis bonos")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("Suma un bono desde la página de cualquier misión activa: va al piloto cuando se aprueba la entrega. Si la misión no se completa, puedes pasarlo a otra misión cercana; si no eliges, se te devuelve solo.")}
        </p>
        {(me?.donations ?? []).length === 0 && <p className="text-sm text-muted-foreground">{t("Todavía no sumaste bonos.")}</p>}
        <ul className="space-y-2">
          {(me?.donations ?? []).map((d) => {
            const m = missionById.get(d.mission_id);
            const settleable = m && ["funding_failed", "partial"].includes(m.status) && d.status === "confirmed" && !settledIds.has(d.id);
            const nearby = targets.filter((x) => x.id !== d.mission_id);
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 text-sm">
                <span>
                  <Money v={d.amount_usdc} /> {t("a")}{" "}
                  <Link className="underline" href={`/missions/${d.mission_id}`}>
                    {m?.title ?? t("misión")}
                  </Link>{" "}
                  {m && <StatusBadge status={m.status} />}
                  {settledIds.has(d.id) && <span className="ml-2 text-xs text-muted-foreground">{t("devuelto o reasignado")}</span>}
                </span>
                {settleable && (
                  <span className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => call(`/api/donations/${d.id}/settle`, { choice: "refund" }, t("Devolución enviada"))}>
                      {t("Devolverme mi parte")}
                    </Button>
                    {nearby.length > 0 && (
                      <select
                        className="rounded-md border border-input bg-background px-2 text-sm"
                        defaultValue=""
                        onChange={(e) => e.target.value && call(`/api/donations/${d.id}/settle`, { choice: "reassign", targetMissionId: e.target.value }, t("Tu aporte pasó como bono a la otra misión"))}
                        aria-label={t("Pasar a otra misión")}
                      >
                        <option value="">{t("Pasar como bono a otra misión…")}</option>
                        {nearby.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.title}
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
        <h2 className="font-display text-2xl">{t("Mi feed")}</h2>
        {(me?.feed ?? []).length === 0 && <p className="text-sm text-muted-foreground">{t("Sigue una misión o suma un bono para verla aquí.")}</p>}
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
    </>
  );
}
