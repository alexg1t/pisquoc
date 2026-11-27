"use client";

import dynamic from "next/dynamic";

// Leaflet usa `window`: los mapas solo se cargan en el cliente.
const loading = () => <div className="h-[300px] animate-pulse rounded-xl bg-muted" aria-label="Cargando mapa" />;

export const MissionsMap = dynamic(() => import("./MapImpl").then((m) => m.MissionsMap), { ssr: false, loading });
export const DrawAreaMap = dynamic(() => import("./MapImpl").then((m) => m.DrawAreaMap), { ssr: false, loading });
export const OrthoCompareMap = dynamic(() => import("./MapImpl").then((m) => m.OrthoCompareMap), { ssr: false, loading });
export const AreaMap = dynamic(() => import("./MapImpl").then((m) => m.AreaMap), { ssr: false, loading });
