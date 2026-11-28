// Montos en unidades base de USDC (6 decimales), siempre como bigint o string.
export const USDC_DECIMALS = 6;
// ponytail: tasa fija PEN/USD, leer una API de tipo de cambio si hace falta precisión.
export const PEN_PER_USD = 3.75;

export function toBase(usdc: string): bigint {
  const m = usdc.trim().match(/^(\d+)(?:[.,](\d{0,6}))?$/);
  if (!m) throw new Error("Monto inválido");
  return BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? "").padEnd(6, "0") || "0");
}

export function fromBase(base: bigint | string | number): string {
  const b = BigInt(base);
  const whole = b / 1_000_000n;
  const frac = (b % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

export function formatUsd(base: bigint | string | number): string {
  return `US$ ${Number(fromBase(base)).toLocaleString("es-PE", { maximumFractionDigits: 2 })}`;
}

export function formatPen(base: bigint | string | number): string {
  const pen = Number(fromBase(base)) * PEN_PER_USD;
  return `≈ S/ ${pen.toLocaleString("es-PE", { maximumFractionDigits: 0 })}`;
}
