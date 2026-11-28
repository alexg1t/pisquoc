"use client";

import "leaflet/dist/leaflet.css";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import { useEffect, useRef, useState } from "react";
import {
  CircleMarker,
  GeoJSON as GeoJSONLayer,
  ImageOverlay,
  LayersControl,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import { directionsUrl, type Alert, type Mission, type TakeoffPoint } from "@/lib/missions/types";
import { STATUS_LABEL } from "@/lib/missions/labels";
import { useT } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/en";

const PERU_CENTER: [number, number] = [-9.19, -75.02];
// Todos los mapas se quedan en Perú: no se sale del país ni se aleja el zoom más allá.
const PERU = { maxBounds: [[-18.6, -81.6], [0.2, -68.4]] as L.LatLngBoundsExpression, maxBoundsViscosity: 1, minZoom: 5 };
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const OSM = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

const STATUS_COLOR: Record<string, string> = {
  funding: "#d9a441",
  available: "#2b7a8c",
  in_flight: "#3b82f6",
  in_review: "#7c3aed",
  processing_ortho: "#3b82f6",
  in_review_ortho: "#7c3aed",
  paid: "#059669",
  partial: "#ea580c",
  funding_failed: "#e11d48",
};

export function centroid(p: GeoJSON.Polygon): [number, number] {
  const r = p.coordinates[0].slice(0, -1);
  return [r.reduce((s, c) => s + c[1], 0) / r.length, r.reduce((s, c) => s + c[0], 0) / r.length];
}

function FitTo({ polygon, points }: { polygon?: GeoJSON.Polygon; points?: TakeoffPoint[] }) {
  const map = useMap();
  // Por contenido, no por referencia: la página recarga la misión cada pocos segundos y no debe reencuadrar el mapa.
  const key = JSON.stringify([polygon, points?.map((p) => [p.lat, p.lng])]);
  useEffect(() => {
    const [poly, pts] = JSON.parse(key) as [GeoJSON.Polygon | undefined, [number, number][] | undefined];
    if (!poly) return;
    const b = L.geoJSON(poly).getBounds();
    for (const p of pts ?? []) b.extend(p);
    map.fitBounds(b, { padding: [24, 24] });
  }, [map, key]);
  return null;
}

const takeoffIcon = (n: number) =>
  L.divIcon({
    className: "",
    html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#0f766e;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:#fff;font:600 12px/1 sans-serif">${n}</span></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 26],
    popupAnchor: [0, -24],
  });

/** Puntos de despegue sugeridos por el creador. Editables (arrastrables) solo al crear la misión. */
function TakeoffMarkers({ points, onMove }: { points: TakeoffPoint[]; onMove?: (i: number, p: { lat: number; lng: number }) => void }) {
  const { t } = useT();
  return (
    <>
      {points.map((p, i) => (
        <Marker
          key={i}
          position={[p.lat, p.lng]}
          icon={takeoffIcon(i + 1)}
          draggable={!!onMove}
          pmIgnore // la herramienta de dibujo no los toca: se quitan desde la lista
          eventHandlers={onMove ? { dragend: (e) => onMove(i, (e.target as L.Marker).getLatLng()) } : undefined}
        >
          <Popup>
            <strong>{t("Despegue sugerido {n}", { n: i + 1 })}</strong>
            {p.note && (
              <>
                <br />
                {p.note}
              </>
            )}
            <br />
            <a href={directionsUrl(p)} target="_blank" rel="noreferrer">
              {t("Cómo llegar")}
            </a>
          </Popup>
        </Marker>
      ))}
    </>
  );
}

function Base({ satellite = false }: { satellite?: boolean }) {
  const { t } = useT();
  return (
    <LayersControl position="topright">
      <LayersControl.BaseLayer checked={!satellite} name={t("Mapa")}>
        <TileLayer url={OSM} attribution="&copy; OpenStreetMap" />
      </LayersControl.BaseLayer>
      <LayersControl.BaseLayer checked={satellite} name={t("Satélite")}>
        <TileLayer url={ESRI} attribution="Imagery &copy; Esri" maxZoom={19} />
      </LayersControl.BaseLayer>
    </LayersControl>
  );
}

/**
 * Alertas oficiales (posición aproximada: centro de la provincia o del departamento).
 * Mientras se dibuja un área no reciben clics, así el clic llega a la herramienta de dibujo.
 */
function AlertMarkers({ alerts, onAlert, actionLabel }: { alerts: Alert[]; onAlert?: (a: Alert) => void; actionLabel: Key }) {
  const map = useMap();
  const { t } = useT();
  const [drawing, setDrawing] = useState(false);
  useEffect(() => {
    const on = () => setDrawing(true);
    const off = () => setDrawing(false);
    map.on("pm:drawstart", on);
    map.on("pm:drawend", off);
    return () => {
      map.off("pm:drawstart", on);
      map.off("pm:drawend", off);
    };
  }, [map]);
  return (
    <>
      {alerts
        .filter((a) => a.lat != null && a.lng != null)
        .map((a) => (
          // `interactive` solo se lee al crear la capa: la key la recrea al entrar y salir del dibujo.
          <CircleMarker
            key={`${a.id}:${drawing}`}
            center={[a.lat!, a.lng!]}
            radius={14}
            interactive={!drawing}
            pathOptions={{ color: "#b45309", weight: 2, dashArray: "4 3", fillColor: "#f59e0b", fillOpacity: 0.25 }}
          >
            <Popup>
              <strong>{a.hazard}</strong>
              <br />
              {a.source.toUpperCase()} · {a.department}
              {a.province ? `, ${a.province}` : ""}
              <br />
              {onAlert && (
                <button type="button" className="mt-1 underline" onClick={() => onAlert(a)}>
                  {t(actionLabel)}
                </button>
              )}
            </Popup>
          </CircleMarker>
        ))}
    </>
  );
}

/** Mapa público de misiones y alertas (FR-031). */
export function MissionsMap({
  missions,
  alerts = [],
  onAlert,
  height = 520,
}: {
  missions: Mission[];
  alerts?: Alert[];
  onAlert?: (a: Alert) => void;
  height?: number;
}) {
  const { t } = useT();
  return (
    <MapContainer center={PERU_CENTER} zoom={5} style={{ height }} scrollWheelZoom {...PERU}>
      <Base />
      {missions.map((m) => (
        <CircleMarker key={m.id} center={centroid(m.area)} radius={9} pathOptions={{ color: "#fff", weight: 2, fillColor: STATUS_COLOR[m.status] ?? "#555", fillOpacity: 0.95 }}>
          <Popup>
            <strong>{m.title}</strong>
            <br />
            {STATUS_LABEL[m.status] ? t(STATUS_LABEL[m.status]) : m.status}
            <br />
            <a href={`/missions/${m.id}`}>{t("Ver misión →")}</a>
          </Popup>
        </CircleMarker>
      ))}
      <AlertMarkers alerts={alerts} onAlert={onAlert} actionLabel="Crear misión aquí" />
    </MapContainer>
  );
}

function DrawControl({
  value,
  onChange,
  onMarker,
}: {
  value: GeoJSON.Polygon | null;
  onChange: (p: GeoJSON.Polygon | null) => void;
  /** Con esto la barra suma la herramienta de marcador: cada marcador es un punto de despegue sugerido. */
  onMarker?: (p: { lat: number; lng: number }) => void;
}) {
  const map = useMap();
  const { lang } = useT();
  const layerRef = useRef<L.Layer | null>(null);
  // Último polígono que salió de este mapa: si `value` es otro, vino de fuera (una alerta) y reemplaza al dibujado.
  const emittedRef = useRef<GeoJSON.Polygon | null>(null);
  useEffect(() => {
    map.pm.addControls({ position: "topleft", drawPolygon: true, editMode: true, removalMode: true, drawMarker: !!onMarker, drawCircleMarker: false, drawPolyline: false, drawRectangle: true, drawCircle: false, drawText: false, cutPolygon: false, rotateMode: false, dragMode: true });
    map.pm.setLang(lang);
    const emit = (layer: L.Layer) => {
      const gj = (layer as L.Polygon).toGeoJSON() as GeoJSON.Feature<GeoJSON.Polygon>;
      emittedRef.current = gj.geometry;
      onChange(gj.geometry);
    };
    const onCreate = (e: { layer: L.Layer; shape?: string }) => {
      if (e.shape === "Marker") {
        // El marcador lo dibuja React (TakeoffMarkers) a partir del estado; el de geoman se descarta.
        map.removeLayer(e.layer);
        const { lat, lng } = (e.layer as L.Marker).getLatLng();
        onMarker?.({ lat, lng });
        return;
      }
      if (layerRef.current) map.removeLayer(layerRef.current);
      layerRef.current = e.layer;
      e.layer.on("pm:edit", () => emit(e.layer));
      emit(e.layer);
    };
    const onRemove = () => {
      layerRef.current = null;
      emittedRef.current = null;
      onChange(null);
    };
    map.on("pm:create", onCreate as never);
    map.on("pm:remove", onRemove);
    return () => {
      map.off("pm:create", onCreate as never);
      map.off("pm:remove", onRemove);
      map.pm.removeControls();
    };
  }, [map, onChange, onMarker, lang]);

  // Polígono que llega de fuera (prellenado desde una alerta): reemplaza al dibujado.
  useEffect(() => {
    if (!value || value === emittedRef.current) return;
    if (layerRef.current) map.removeLayer(layerRef.current);
    const layer = L.geoJSON(value).getLayers()[0] as L.Polygon;
    layer.addTo(map);
    layerRef.current = layer;
    emittedRef.current = value;
    layer.on("pm:edit", () => {
      emittedRef.current = (layer.toGeoJSON() as GeoJSON.Feature<GeoJSON.Polygon>).geometry;
      onChange(emittedRef.current);
    });
    map.fitBounds(layer.getBounds(), { padding: [24, 24] });
  }, [value, map, onChange]);
  return null;
}

export function DrawAreaMap({
  value,
  onChange,
  alerts = [],
  onAlert,
  takeoff = [],
  onAddTakeoff,
  onMoveTakeoff,
}: {
  value: GeoJSON.Polygon | null;
  onChange: (p: GeoJSON.Polygon | null) => void;
  alerts?: Alert[];
  onAlert?: (a: Alert) => void;
  takeoff?: TakeoffPoint[];
  onAddTakeoff?: (p: { lat: number; lng: number }) => void;
  onMoveTakeoff?: (i: number, p: { lat: number; lng: number }) => void;
}) {
  return (
    <MapContainer center={PERU_CENTER} zoom={6} style={{ height: 420 }} {...PERU}>
      <Base satellite />
      <AlertMarkers alerts={alerts} onAlert={onAlert} actionLabel="Usar esta alerta" />
      <TakeoffMarkers points={takeoff} onMove={onMoveTakeoff} />
      <DrawControl value={value} onChange={onChange} onMarker={onAddTakeoff} />
    </MapContainer>
  );
}

/** Divide el mapa: satélite a la izquierda del deslizador, ortomosaico del dron a la derecha (FR-023). */
function OrthoClip({ split }: { split: number }) {
  const map = useMap();
  useEffect(() => {
    const apply = () => {
      const pane = map.getPane("ortho");
      if (!pane) return;
      const size = map.getSize();
      const x = (size.x * split) / 100;
      const nw = map.containerPointToLayerPoint([0, 0]);
      const se = map.containerPointToLayerPoint(size);
      pane.style.clipPath = `polygon(${nw.x + x}px ${nw.y}px, ${se.x}px ${nw.y}px, ${se.x}px ${se.y}px, ${nw.x + x}px ${se.y}px)`;
    };
    apply();
    map.on("move zoom resize", apply);
    return () => {
      map.off("move zoom resize", apply);
    };
  }, [map, split]);
  return null;
}

function OrthoPane() {
  const map = useMap();
  if (!map.getPane("ortho")) {
    const p = map.createPane("ortho");
    p.style.zIndex = "450";
  }
  return null;
}

export function OrthoCompareMap({
  area,
  imageUrl,
  bounds,
  capturedOn,
}: {
  area: GeoJSON.Polygon;
  imageUrl: string;
  bounds: { north: number; south: number; east: number; west: number };
  capturedOn: string | null;
}) {
  const { t } = useT();
  const [split, setSplit] = useState(50);
  const [wayback, setWayback] = useState<{ url: string; date: string } | null>(null);

  useEffect(() => {
    // Esri Wayback: versión con fecha conocida para rotular la capa satelital.
    fetch("https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json")
      .then((r) => r.json())
      .then((cfg: Record<string, { itemTitle: string; itemURL: string }>) => {
        const latest = Object.entries(cfg).sort((a, b) => Number(b[0]) - Number(a[0]))[0]?.[1];
        const date = latest?.itemTitle.match(/\d{4}-\d{2}-\d{2}/)?.[0];
        if (latest && date) setWayback({ url: latest.itemURL.replace("{level}", "{z}").replace("{row}", "{y}").replace("{col}", "{x}"), date });
      })
      .catch(() => setWayback(null));
  }, []);

  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-xl">
        <MapContainer center={centroid(area)} zoom={16} style={{ height: 460 }} {...PERU}>
          <TileLayer url={wayback?.url ?? ESRI} attribution="Imagery &copy; Esri" maxZoom={20} />
          <GeoJSONLayer data={area} style={{ color: "#f59e0b", weight: 2, fillOpacity: 0 }} />
          <OrthoPane />
          <ImageOverlay url={imageUrl} bounds={[[bounds.south, bounds.west], [bounds.north, bounds.east]]} pane="ortho" />
          <OrthoClip split={split} />
          <FitTo polygon={area} />
        </MapContainer>
        <div className="pointer-events-none absolute inset-y-0 z-[1000] w-0.5 bg-white shadow" style={{ left: `${split}%` }} aria-hidden />
        <span className="absolute bottom-2 left-2 z-[1000] rounded bg-black/70 px-2 py-1 text-xs text-white">
          {t("Satélite")} {wayback ? `(${wayback.date})` : t("(fecha según Esri)")}
        </span>
        <span className="absolute bottom-2 right-2 z-[1000] rounded bg-black/70 px-2 py-1 text-xs text-white">
          {t("Dron")} {capturedOn ? `(${capturedOn})` : ""}
        </span>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <span className="shrink-0 text-muted-foreground">{t("Satélite")}</span>
        <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} className="w-full accent-[var(--primary)]" aria-label={t("Comparar satélite y dron")} />
        <span className="shrink-0 text-muted-foreground">{t("Dron")}</span>
      </label>
    </div>
  );
}

export function AreaMap({ area, takeoff = [], height = 300 }: { area: GeoJSON.Polygon; takeoff?: TakeoffPoint[]; height?: number }) {
  return (
    <MapContainer center={centroid(area)} zoom={14} style={{ height }} scrollWheelZoom={false} {...PERU}>
      <Base satellite />
      <GeoJSONLayer data={area} style={{ color: "#f59e0b", weight: 2, fillOpacity: 0.15 }} />
      <TakeoffMarkers points={takeoff} />
      <FitTo polygon={area} points={takeoff} />
    </MapContainer>
  );
}
