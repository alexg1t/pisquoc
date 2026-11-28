"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useMemo, useState } from "react";
import { toast } from "sonner";
import { AreaMap, OrthoCompareMap } from "@/components/map";
import { Countdown, Money, PayBar, StatusBadge, TypeBadge, useNow } from "@/components/missions/bits";
import { DonateDialog } from "@/components/missions/DonateDialog";
import { Timeline } from "@/components/missions/Timeline";
import { Button, buttonVariants } from "@/components/ui/button";
import { useSession } from "@/components/providers/session";
import { q, usePublic } from "@/lib/missions/hooks";
import { PART_LABEL } from "@/lib/missions/labels";
import { activeDeadline, BONUS_OPEN, directionsUrl, explorerAddress, publicFileUrl, type Delivery, type Mission, type MissionEvent } from "@/lib/missions/types";
import { droneById, droneNames, usableDrones } from "@/lib/drones";
import { useT } from "@/lib/i18n";
import { translate, translateError, type Lang } from "@/lib/i18n/core";

/** Descarga un archivo de la API; si la API responde con error, lo muestra en vez de bajar el JSON. */
async function download(url: string, filename: string, lang: Lang) {
  const r = await fetch(url);
  if (!r.ok) {
    const err = (await r.json().catch(() => null))?.error;
    return void toast.error(err ? translateError(lang, err.message, err.code) : translate(lang, "No se pudo generar el plan"));
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function MissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const s = useSession();
  const { t, lang } = useT();
  const [busy, setBusy] = useState(false);
  const [drone, setDrone] = useState("");
  const router = useRouter();
  const now = useNow(5000);
  const mission = usePublic<Mission>(() => q().from("missions").select("*").eq("id", id).single(), [id], 5000);
  const events = usePublic<MissionEvent[]>(() => q().from("mission_events").select("*").eq("mission_id", id).order("created_at"), [id], 5000);
  const deliveries = usePublic<Delivery[]>(
    () => q().from("deliveries").select("*, delivery_files(*)").eq("mission_id", id).order("submitted_at"),
    [id],
    10000,
  );
  const m = mission.data;
  const evs = useMemo(() => events.data ?? [], [events.data]);
  const bonuses = evs.filter((e) => e.type === "donation" && e.status === "confirmed" && e.actor_id !== mission.data?.creator_id);
  const ortho = [...(deliveries.data ?? [])].reverse().find((d) => d.part === "ortho" && d.ortho_bounds && d.review_status !== "rejected");
  const orthoFile = ortho?.delivery_files?.find((f) => f.kind === "ortho_image");
  const pendingReview = (deliveries.data ?? []).find((d) => d.review_status === "pending");

  if (mission.error) return <p className="text-muted-foreground">{mission.error}</p>;
  if (!m) return <div className="h-96 animate-pulse rounded-xl bg-muted" />;

  const deadline = activeDeadline(m);
  const isCreator = s.profile?.id === m.creator_id;
  const isPilot = s.profile?.id === m.pilot_id;
  const expired = deadline && Date.parse(deadline.at) <= now;
  const retained = BigInt(m.funded_usdc) - BigInt(m.paid_usdc) - BigInt(m.refunded_usdc);
  const isMember = s.profile?.role === "member";
  const canBonus = BONUS_OPEN.includes(m.status) && (!s.profile || (isMember && !isPilot));

  const reload = () => {
    void mission.reload();
    void events.reload();
    void deliveries.reload();
  };

  // Drones del piloto que sirven para esta misión; con varios, elige con cuál la toma.
  const usable = usableDrones(m.allowed_drones, s.profile?.drones ?? []);
  const takeBlocked = !!m.allowed_drones && usable.length === 0;
  const chosen = usable.includes(drone) ? drone : usable[0];
  const pilotDrone = isPilot ? droneById(m.pilot_drone) : undefined;

  async function remove() {
    if (!confirm(t("¿Borrar esta misión? No se puede deshacer."))) return;
    setBusy(true);
    try {
      await s.authFetch(`/api/missions/${id}`, { method: "DELETE" });
      toast.success(t("Misión borrada"));
      router.push("/me");
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  }

  async function act(url: string, ok: string, body: unknown = {}) {
    setBusy(true);
    try {
      await s.authFetch(url, { method: "POST", json: body });
      toast.success(ok);
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <TypeBadge type={m.type} demo={m.demo} />
            <StatusBadge status={m.status} />
            {m.requires_license && <span className="text-xs text-muted-foreground">{t("Exige licencia verificada")}</span>}
            <span className="text-xs text-muted-foreground">{m.allowed_drones ? `${t("Drones:")} ${droneNames(m.allowed_drones)}` : t("Cualquier dron")}</span>
          </div>
          <h1 className="font-display text-3xl leading-tight sm:text-4xl">{m.title}</h1>
          <p className="text-sm text-muted-foreground">
            {m.hectares} ha
            {m.type === "mapping" && ` · ${t("altura")} ${m.altitude_m} m · ${t("traslape")} ${m.overlap_front_pct}/${m.overlap_side_pct} %`}
          </p>
        </div>

        {ortho && orthoFile ? (
          <OrthoCompareMap area={m.area} imageUrl={publicFileUrl(orthoFile.storage_path)} bounds={ortho.ortho_bounds!} capturedOn={ortho.ortho_captured_on} />
        ) : (
          <div className="overflow-hidden rounded-xl border border-border">
            <AreaMap area={m.area} takeoff={m.takeoff_points} height={360} />
          </div>
        )}

        {m.takeoff_points.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-sm font-medium">{t("Puntos de despegue sugeridos por el creador")}</h2>
            <ol className="space-y-1 text-sm">
              {m.takeoff_points.map((p, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">{i + 1}.</span>
                  <span>{p.note || t("Sin nota")}</span>
                  <a className="underline underline-offset-2" href={directionsUrl(p)} target="_blank" rel="noreferrer">
                    {t("Cómo llegar")}
                  </a>
                </li>
              ))}
            </ol>
            <p className="text-xs text-muted-foreground">{t("Son sugerencias: el piloto decide desde dónde despega.")}</p>
          </section>
        )}

        {m.description && <p className="whitespace-pre-line leading-relaxed">{m.description}</p>}

        {(deliveries.data ?? []).length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-xl">{t("Entregas del piloto")}</h2>
            {(deliveries.data ?? []).map((d) => (
              <article key={d.id} className="space-y-2 rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium capitalize">
                    {PART_LABEL[d.part] ? t(PART_LABEL[d.part]) : d.part} · {t("intento")} {d.attempt}
                  </span>
                  <span className="text-muted-foreground">{t(({ pending: "En revisión", approved: "Aprobada", auto_approved: "Aprobada automáticamente", rejected: "Rechazada" } as const)[d.review_status]!)}</span>
                </div>
                {d.note && <p className="text-sm">{d.note}</p>}
                {d.reject_reason && <p className="text-sm text-rose-700">{t("Motivo del rechazo:")} {d.reject_reason}</p>}
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {d.delivery_files?.map((f) => (
                    <li key={f.id}>
                      <a href={publicFileUrl(f.storage_path)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-border">
                        {f.mime.startsWith("image/") && f.mime !== "image/tiff" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={publicFileUrl(f.storage_path)} alt={`${t("Archivo")} ${f.kind}`} className="aspect-square w-full object-cover" loading="lazy" />
                        ) : (
                          <span className="flex aspect-square items-center justify-center bg-muted text-xs">{f.kind}</span>
                        )}
                      </a>
                      <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground" title={f.sha256}>
                        {t("huella")} {f.sha256.slice(0, 10)}…
                      </p>
                    </li>
                  ))}
                </ul>
                <p className="font-mono text-[10px] text-muted-foreground">{t("Manifiesto registrado onchain:")} {d.manifest_sha256}</p>
              </article>
            ))}
          </section>
        )}
      </div>

      <aside className="space-y-6">
        <section className="space-y-4 rounded-xl border border-border bg-card p-5">
          <PayBar m={m} bonuses={bonuses.length} />
          {deadline && (
            <p className="text-sm">
              <Countdown at={deadline.at} label={deadline.label} />
            </p>
          )}
          {m.status === "funding" &&
            (isCreator ? (
              <>
                <DonateDialog m={m} mode="base" onDone={reload} defaultOpen />
                {BigInt(m.funded_usdc) === 0n && (
                  <Button variant="ghost" size="sm" className="w-full text-rose-700" disabled={busy} onClick={remove}>
                    {t("Borrar misión (aún no pagada)")}
                  </Button>
                )}
              </>
            ) : (
              <p className="rounded-lg bg-muted p-3 text-sm">{t("Esperando que el creador pague el vuelo. Luego queda disponible para los pilotos.")}</p>
            ))}
          {canBonus && <DonateDialog m={m} mode="bonus" onDone={reload} />}
          {m.status === "funding_failed" && (
            <p className="rounded-lg bg-muted p-3 text-sm">
              {BigInt(m.funded_usdc) === 0n
                ? t("El creador no pagó el vuelo a tiempo. No se movió dinero.")
                : t("Nadie tomó la misión a tiempo. Al creador se le devuelve su pago de inmediato; cada donante puede pasar su bono a otra misión cercana o se le devuelve solo.")}
            </p>
          )}
          {m.status === "partial" && (
            <p className="rounded-lg bg-muted p-3 text-sm">
              {t("El ortomosaico no llegó. El piloto cobró la primera parte; el resto vuelve al creador y a los donantes en proporción.")}
            </p>
          )}
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-muted-foreground">{t("Recibido")}</dt>
            <dd className="text-right"><Money v={m.funded_usdc} /></dd>
            <dt className="text-muted-foreground">{t("Pagado al piloto")}</dt>
            <dd className="text-right"><Money v={m.paid_usdc} /></dd>
            <dt className="text-muted-foreground">{t("Devuelto")}</dt>
            <dd className="text-right"><Money v={m.refunded_usdc} /></dd>
            <dt className="text-muted-foreground">{t("En el depósito")}</dt>
            <dd className="text-right"><Money v={retained} /></dd>
          </dl>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <a className="underline underline-offset-2" href={explorerAddress(m.onchain_address)} target="_blank" rel="noreferrer">
              {t("Ver la misión en el registro público")}
            </a>
            <a className="underline underline-offset-2" href={explorerAddress(m.vault_address)} target="_blank" rel="noreferrer">
              {t("Ver el depósito")}
            </a>
          </div>
        </section>

        <section className="flex flex-wrap gap-2">
          {s.profile && (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => act(`/api/missions/${m.id}/follow`, t("Ahora sigues esta misión"))}>
              {t("Seguir misión")}
            </Button>
          )}
          {m.type === "mapping" &&
            // El plan depende del dron con el que el piloto tomó la misión; los demás ven el KML del área.
            (pilotDrone?.app === "litchi" ? (
              <>
                <Button size="sm" variant="outline" onClick={() => download(`/api/missions/${m.id}/plan?format=litchi`, `pisquoc-${m.id.slice(0, 8)}-litchi.csv`, lang)}>
                  {t("Plan para Litchi (CSV)")}
                </Button>
                <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`/api/missions/${m.id}/plan`}>
                  {t("KML para Dronelink o a mano")}
                </a>
              </>
            ) : (
              <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`/api/missions/${m.id}/plan`}>
                {pilotDrone?.app === "pilot2" ? t("KML para DJI Pilot 2") : t("Descargar KML del área")}
              </a>
            ))}
          {m.status === "available" && isMember && (
            <>
              {usable.length > 1 && (
                <select className="h-8 rounded-md border border-border bg-background px-2 text-sm" value={chosen} onChange={(e) => setDrone(e.target.value)} aria-label={t("Dron con el que vuelas")}>
                  {usable.map((id) => (
                    <option key={id} value={id}>
                      {droneById(id)?.name ?? id}
                    </option>
                  ))}
                </select>
              )}
              <Button size="sm" disabled={busy || takeBlocked} onClick={() => act(`/api/missions/${m.id}/take`, t("Tomaste la misión: tu plazo empezó"), chosen ? { drone: chosen } : {})}>
                {t("Tomar misión")}
              </Button>
              {takeBlocked && (
                <p className="w-full text-xs text-muted-foreground">
                  {t("Necesitas uno de estos drones:")} {droneNames(m.allowed_drones!)}.{" "}
                  <Link href="/me" className="underline">
                    {t("Agrégalo en Mi panel")}
                  </Link>
                </p>
              )}
            </>
          )}
          {isPilot && ["in_flight", "processing_ortho"].includes(m.status) && (
            <Link className={buttonVariants({ size: "sm" })} href="/me">
              {t("Subir entrega")}
            </Link>
          )}
          {isCreator && pendingReview && (
            <Link className={buttonVariants({ size: "sm" })} href={`/review/${pendingReview.id}`}>
              {t("Revisar entrega")}
            </Link>
          )}
        </section>

        {expired && (
          <section className="rounded-xl border border-dashed border-border p-4 text-sm">
            <p className="font-medium">{t("El plazo venció")}</p>
            <p className="text-muted-foreground">
              {t("El sistema lo aplica solo en menos de un minuto. Cualquiera puede ejecutarlo también, sin depender de la plataforma:")}
            </p>
            <code className="mt-2 block overflow-x-auto rounded bg-muted p-2 text-xs">npx tsx scripts/crank.mts {m.id} &lt;wallet.json&gt;</code>
          </section>
        )}

        <section className="space-y-3">
          <h2 className="font-display text-xl">{t("Línea de tiempo")}</h2>
          <Timeline events={evs} creatorId={m.creator_id} />
        </section>
      </aside>
    </div>
  );
}
