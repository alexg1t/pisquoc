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
import type { Alert } from "@/lib/missions/types";
import { cn } from "@/lib/utils";

function NewMission() {
  const s = useSession();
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
    setTitle(`${a.timing === "forecast" ? "Mapeo preventivo" : "Reporte rápido"}: ${a.hazard} en ${a.province ?? a.department ?? "zona"}`);
    setDescription(`Creada desde una alerta oficial de ${a.source.toUpperCase()}: ${a.url}`);
    if (a.lat != null && a.lng != null) setArea(squareAround(a.lat, a.lng, 50));
  }, []);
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
    if (!s.profile) return toast.error("Inicia sesión para crear una misión");
    if (!area) return toast.error("Dibuja el área en el mapa");
    if (!goalBase || goalBase <= 0n) return toast.error("Indica cuánto le pagas al piloto");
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
          ...(type === "mapping" ? { altitudeM: altitude, overlapFrontPct: front, overlapSidePct: side } : {}),
        },
      });
      toast.success("Misión creada. Ahora paga el vuelo para publicarla");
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
          <h1 className="font-display text-3xl">Crear una misión</h1>
          {alert && (
            <p className="mt-2 rounded-lg bg-accent/30 p-3 text-sm">
              Prellenada desde la alerta <strong>{alert.hazard}</strong> ({alert.source.toUpperCase()}). Revisa todo antes de publicar.
            </p>
          )}
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Tipo de misión</legend>
          <div className="grid grid-cols-2 gap-2">
            {[
              ["quick_report", "Reporte rápido", "Fotos y videos de un lugar concreto. Ideal después de un evento."],
              ["mapping", "Mapeo", "Vuelo con plan para un ortomosaico. Ideal para prevención y recuperación."],
            ].map(([v, t, d]) => (
              <label key={v} className={cn("cursor-pointer rounded-xl border p-3 text-sm", type === v ? "border-primary bg-primary/5" : "border-border")}>
                <input type="radio" name="type" value={v} checked={type === v} onChange={() => setType(v as typeof type)} className="sr-only" />
                <span className="block font-medium">{t}</span>
                <span className="text-muted-foreground">{d}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <Label htmlFor="title">Título</Label>
          <Input id="title" required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej. Mapeo de la quebrada Santa Eulalia" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="desc">¿Qué quieres ver?</Label>
          <Textarea id="desc" rows={4} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Viviendas expuestas, cauce, accesos…" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="goal">Pago al piloto (USD)</Label>
          <Input id="goal" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} />
          <p className="text-xs text-muted-foreground">
            {goalBase ? formatPen(goalBase) : "Monto inválido"} · Pagas el vuelo completo al publicar. Las donaciones suman un bono para el piloto.
          </p>
        </div>

        {type === "mapping" && (
          <div className="grid grid-cols-3 gap-3">
            {[
              ["Altura (m)", altitude, setAltitude, 20, 120],
              ["Traslape frontal (%)", front, setFront, 50, 90],
              ["Traslape lateral (%)", side, setSide, 50, 90],
            ].map(([l, v, set, min, max]) => (
              <div key={l as string} className="space-y-1.5">
                <Label className="text-xs">{l as string}</Label>
                <Input type="number" min={min as number} max={max as number} value={v as number} onChange={(e) => (set as (n: number) => void)(Number(e.target.value))} />
              </div>
            ))}
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Drones permitidos</legend>
          <p className="text-xs text-muted-foreground">
            Limítalos si tu equipo necesita cierta calidad de imagen. Resolución aproximada a {refAlt} m
            {type === "quick_report" ? " (referencia)" : ""}.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={allowed.length === 0} onChange={() => setAllowed([])} />
            Libre (cualquier dron)
          </label>
          {DRONES.map((d) => (
            <label key={d.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={allowed.includes(d.id)}
                onChange={() => setAllowed((a) => (a.includes(d.id) ? a.filter((x) => x !== d.id) : [...a, d.id]))}
              />
              {d.name}
              <span className="text-muted-foreground">≈ {gsdCm(d, refAlt).toLocaleString("es-PE", { maximumFractionDigits: 1 })} cm/px</span>
            </label>
          ))}
        </fieldset>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={requiresLicense} onChange={(e) => setRequiresLicense(e.target.checked)} />
          Exigir piloto con licencia verificada
        </label>
        {s.profile?.is_admin && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
            Misión demo (plazos de minutos, se muestra marcada como demo)
          </label>
        )}

        <Button type="submit" size="lg" disabled={busy || !canCreate}>
          {busy ? "Creando…" : !s.profile ? "Inicia sesión para publicar" : canCreate ? "Crear y pagar" : "Solo las cuentas de creador publican misiones"}
        </Button>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Área de la misión</p>
        <div className="overflow-hidden rounded-xl border border-border">
          <DrawAreaMap value={area} onChange={onArea} alerts={alerts.data ?? []} onAlert={applyAlert} />
        </div>
        <p className="text-sm text-muted-foreground">
          {area ? `${hectares(area)} ha` : "Usa la herramienta de polígono (arriba a la izquierda) para dibujar el área."}
        </p>
        <p className="text-xs text-muted-foreground">
          Los círculos naranjas son alertas oficiales (ubicación aproximada: centro de la provincia). Toca una y elige «Usar
          esta alerta» para prellenar la misión.
        </p>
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
