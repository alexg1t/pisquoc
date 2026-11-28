"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { DrawAreaMap } from "@/components/map";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/components/providers/session";
import { hectares, squareAround } from "@/lib/geo/area";
import { formatPen, toBase } from "@/lib/money";
import { q, usePublic } from "@/lib/missions/hooks";
import { DRONES, gsdCm } from "@/lib/drones";
import { useT } from "@/lib/i18n";
import { MAX_TAKEOFF_POINTS, type Alert, type TakeoffPoint } from "@/lib/missions/types";
import { cn } from "@/lib/utils";

function NewMission() {
  const s = useSession();
  const { t, locale } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const alertId = params.get("alertId");
  const [type, setType] = useState<"quick_report" | "mapping">("quick_report");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [goal, setGoal] = useState("50");
  const [area, setArea] = useState<GeoJSON.Polygon | null>(null);
  const [altitude, setAltitude] = useState(80);
  const [front, setFront] = useState(75);
  const [side, setSide] = useState(65);
  const [requiresLicense, setRequiresLicense] = useState(false);
  const [demo, setDemo] = useState(false);
  const [allowed, setAllowed] = useState<string[]>([]); // vacío = cualquier dron
  const [alert, setAlert] = useState<Alert | null>(null);
  const [busy, setBusy] = useState(false);

  // Prellena desde una alerta: al llegar con ?alertId= o con "Usar esta alerta" en el mapa.
  const applyAlert = useCallback((a: Alert) => {
    setAlert(a);
    setType(a.timing === "forecast" ? "mapping" : "quick_report");
    setTitle(
      t("{kind}: {hazard} en {place}", {
        kind: a.timing === "forecast" ? t("Mapeo preventivo") : t("Reporte rápido"),
        hazard: a.hazard,
        place: a.province ?? a.department ?? t("zona"),
      }),
    );
    setDescription(t("Creada desde una alerta oficial de {source}: {url}", { source: a.source.toUpperCase(), url: a.url }));
    if (a.lat != null && a.lng != null) setArea(squareAround(a.lat, a.lng, 50));
  }, [t]);
  const alerts = usePublic<Alert[]>(() => q().from("alerts").select("*").order("fetched_at", { ascending: false }).limit(100), []);

  useEffect(() => {
    if (!alertId) return;
    void q()
      .from("alerts")
      .select("*")
      .eq("id", alertId)
      .single()
      .then(({ data }) => data && applyAlert(data as Alert));
  }, [alertId, applyAlert]);

  const onArea = useCallback((p: GeoJSON.Polygon | null) => setArea(p), []);
  const [takeoff, setTakeoff] = useState<TakeoffPoint[]>([]);
  const addTakeoff = useCallback(
    (p: { lat: number; lng: number }) =>
      setTakeoff((list) => {
        if (list.length >= MAX_TAKEOFF_POINTS) {
          toast.info(t("Como máximo 3 puntos de despegue"));
          return list;
        }
        return [...list, p];
      }),
    [t],
  );
  const moveTakeoff = useCallback(
    (i: number, p: { lat: number; lng: number }) => setTakeoff((list) => list.map((x, j) => (j === i ? { ...x, ...p } : x))),
    [],
  );
  const canCreate = !!s.profile && (s.profile.role === "creator" || s.profile.is_admin);
  const refAlt = type === "mapping" ? altitude : 80;
  let goalBase: bigint | null = null;
  try {
    goalBase = toBase(goal);
  } catch {
    goalBase = null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!s.profile) return toast.error(t("Inicia sesión para crear una misión"));
    if (!area) return toast.error(t("Dibuja el área en el mapa"));
    if (!goalBase || goalBase <= 0n) return toast.error(t("Indica cuánto le pagas al piloto"));
    setBusy(true);
    try {
      const r = await s.authFetch<{ id: string }>("/api/missions", {
        method: "POST",
        json: {
          type,
          title,
          description,
          area,
          goalUsdc: goalBase.toString(),
          requiresLicense,
          demo,
          alertId: alert?.id,
          allowedDrones: allowed,
          takeoffPoints: takeoff.map((p) => ({ lat: p.lat, lng: p.lng, note: p.note?.trim() || undefined })),
          ...(type === "mapping" ? { altitudeM: altitude, overlapFrontPct: front, overlapSidePct: side } : {}),
        },
      });
      toast.success(t("Misión creada. Ahora paga el vuelo para publicarla"));
      router.push(`/missions/${r.id}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-3xl">{t("Crear una misión")}</h1>
          {alert && (
            <p className="mt-2 rounded-lg bg-accent/30 p-3 text-sm">
              {t("Prellenada desde la alerta")} <strong>{alert.hazard}</strong> ({alert.source.toUpperCase()}). {t("Revisa todo antes de publicar.")}
            </p>
          )}
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("Tipo de misión")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["quick_report", "Reporte rápido", "Fotos y videos de un lugar concreto. Ideal después de un evento."],
                ["mapping", "Mapeo", "Vuelo con plan para un ortomosaico. Ideal para prevención y recuperación."],
              ] as const
            ).map(([v, name, d]) => (
              <label key={v} className={cn("cursor-pointer rounded-xl border p-3 text-sm", type === v ? "border-primary bg-primary/5" : "border-border")}>
                <input type="radio" name="type" value={v} checked={type === v} onChange={() => setType(v as typeof type)} className="sr-only" />
                <span className="block font-medium">{t(name)}</span>
                <span className="text-muted-foreground">{t(d)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <Label htmlFor="title">{t("Título")}</Label>
          <Input id="title" required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("Ej. Mapeo de la quebrada Santa Eulalia")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="desc">{t("¿Qué quieres ver?")}</Label>
          <Textarea id="desc" rows={4} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("Viviendas expuestas, cauce, accesos…")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="goal">{t("Pago al piloto (USD)")}</Label>
          <Input id="goal" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} />
          <p className="text-xs text-muted-foreground">
            {goalBase ? formatPen(goalBase) : t("Monto inválido")} · {t("Pagas el vuelo completo al publicar. Las donaciones suman un bono para el piloto.")}
          </p>
        </div>

        {type === "mapping" && (
          <div className="grid grid-cols-3 gap-3">
            {[
              [t("Altura (m)"), altitude, setAltitude, 20, 120],
              [t("Traslape frontal (%)"), front, setFront, 50, 90],
              [t("Traslape lateral (%)"), side, setSide, 50, 90],
            ].map(([l, v, set, min, max]) => (
              <div key={l as string} className="space-y-1.5">
                <Label className="text-xs">{l as string}</Label>
                <Input type="number" min={min as number} max={max as number} value={v as number} onChange={(e) => (set as (n: number) => void)(Number(e.target.value))} />
              </div>
            ))}
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("Drones permitidos")}</legend>
          <p className="text-xs text-muted-foreground">
            {t("Limítalos si tu equipo necesita cierta calidad de imagen.")}{" "}
            {type === "quick_report" ? t("Resolución aproximada a {alt} m (referencia).", { alt: refAlt }) : t("Resolución aproximada a {alt} m.", { alt: refAlt })}
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={allowed.length === 0} onChange={() => setAllowed([])} />
            {t("Libre (cualquier dron)")}
          </label>
          {DRONES.map((d) => (
            <label key={d.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={allowed.includes(d.id)}
                onChange={() => setAllowed((a) => (a.includes(d.id) ? a.filter((x) => x !== d.id) : [...a, d.id]))}
              />
              {d.name}
              <span className="text-muted-foreground">≈ {gsdCm(d, refAlt).toLocaleString(locale, { maximumFractionDigits: 1 })} cm/px</span>
            </label>
          ))}
        </fieldset>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={requiresLicense} onChange={(e) => setRequiresLicense(e.target.checked)} />
          {t("Exigir piloto con licencia verificada")}
        </label>
        {s.profile?.is_admin && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
            {t("Misión demo (plazos de minutos, se muestra marcada como demo)")}
          </label>
        )}

        <Button type="submit" size="lg" disabled={busy || !canCreate}>
          {busy ? t("Creando…") : !s.profile ? t("Inicia sesión para publicar") : canCreate ? t("Crear y pagar") : t("Solo las cuentas de creador publican misiones")}
        </Button>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">{t("Área de la misión")}</p>
        <div className="overflow-hidden rounded-xl border border-border">
          <DrawAreaMap
            value={area}
            onChange={onArea}
            alerts={alerts.data ?? []}
            onAlert={applyAlert}
            takeoff={takeoff}
            onAddTakeoff={addTakeoff}
            onMoveTakeoff={moveTakeoff}
          />
        </div>
        <p className="text-sm text-muted-foreground">
          {area ? `${hectares(area)} ha` : t("Usa la herramienta de polígono (arriba a la izquierda) para dibujar el área.")}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("Los círculos naranjas son alertas oficiales (ubicación aproximada: centro de la provincia). Toca una y elige «Usar esta alerta» para prellenar la misión.")}
        </p>

        <fieldset className="space-y-2 pt-2">
          <legend className="text-sm font-medium">{t("Puntos de despegue sugeridos (opcional)")}</legend>
          <p className="text-xs text-muted-foreground">
            {t("Si conoces la zona, marca hasta 3 lugares seguros para despegar con la herramienta de marcador del mapa. Son sugerencias: el piloto decide.")}
          </p>
          {takeoff.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{i + 1}</span>
              <Input
                value={p.note ?? ""}
                maxLength={80}
                placeholder={t("Nota: plaza del caserío, acceso por trocha…")}
                aria-label={t("Nota del punto {n}", { n: i + 1 })}
                onChange={(e) => setTakeoff((list) => list.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))}
              />
              <Button type="button" variant="ghost" size="sm" onClick={() => setTakeoff((list) => list.filter((_, j) => j !== i))}>
                {t("Quitar")}
              </Button>
            </div>
          ))}
        </fieldset>
      </div>
    </form>
  );
}

export default function Page() {
  return (
    <Suspense>
      <NewMission />
    </Suspense>
  );
}
