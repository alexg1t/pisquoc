import "server-only";

/** Lee una variable de entorno del servidor; falla claro si falta (nunca en build). */
export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Falta la variable de entorno ${name}`);
  return v;
}

export const flag = (name: string) => process.env[name] === "true";

export const isDemo = () => flag("DEMO_MODE");

export function demoDurations(): [number, number, number, number] {
  const parts = (process.env.DEMO_DURATIONS ?? "300,120,180,120").split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 5)) {
    throw new Error("DEMO_DURATIONS inválido");
  }
  return parts as [number, number, number, number];
}
