import "server-only";

/** Lee una variable de entorno del servidor; falla claro si falta (nunca en build). */
export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Falta la variable de entorno ${name}`);
  return v;
}

export const flag = (name: string) => process.env[name] === "true";

export const isDemo = () => flag("DEMO_MODE");

/** Segundos de demo: pago base, vuelo, ortomosaico, revisión, toma y ventana para reasignar. */
export function demoDurations(): { funding: number; flight: number; ortho: number; review: number; take: number; claim: number } {
  const parts = (process.env.DEMO_DURATIONS ?? "300,120,180,120,600,120").split(",").map(Number);
  if (parts.length === 4) parts.push(600, 120); // formato anterior: toma y reclamo por defecto
  if (parts.length !== 6 || parts.some((n) => !Number.isFinite(n) || n < 5)) {
    throw new Error("DEMO_DURATIONS inválido: se esperan 6 valores (pago,vuelo,orto,revisión,toma,reclamo)");
  }
  const [funding, flight, ortho, review, take, claim] = parts;
  return { funding, flight, ortho, review, take, claim };
}
