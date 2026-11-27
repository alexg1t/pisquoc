import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

// Errores del programa (PisquocError) → HTTP (contracts/api.md)
const PROGRAM_ERRORS: Record<number, [number, string, string]> = {
  6000: [403, "UNAUTHORIZED", "No autorizado"],
  6001: [409, "INVALID_STATE", "La misión no permite esta acción en su estado actual"],
  6002: [409, "DEADLINE_PASSED", "El plazo ya venció"],
  6003: [409, "DEADLINE_NOT_REACHED", "El plazo todavía no vence"],
  6004: [409, "NOTHING_TO_EXPIRE", "No hay plazos vencidos"],
  6005: [400, "ZERO_AMOUNT", "El monto debe ser mayor que cero"],
  6006: [409, "EXCEEDS_REMAINING", "El monto excede lo que falta para la meta"],
  6007: [403, "CREATOR_CANNOT_TAKE", "El creador no puede ser el piloto"],
  6008: [403, "WRONG_PILOT", "La cuenta no es la del piloto asignado"],
  6009: [403, "WRONG_DONOR", "La cuenta no es la del donante"],
  6010: [409, "ALREADY_SETTLED", "La donación ya fue liquidada"],
  6011: [400, "INVALID_DURATIONS", "Plazos inválidos"],
  6012: [400, "INVALID_SOURCE", "Origen inválido"],
  6013: [500, "MATH_OVERFLOW", "Error aritmético"],
  6014: [409, "WRONG_BASE_AMOUNT", "El pago base debe ser exactamente el monto de la misión"],
  6015: [403, "PILOT_CANNOT_DONATE", "No puedes sumar un bono a la misión que estás volando"],
};

/** Código de error del programa dentro de un error de RPC/simulación, si lo hay. */
export function programErrorCode(e: unknown): number | null {
  // El contexto de los errores de @solana/kit trae BigInt: sin el replacer, JSON.stringify lanza y el evento
  // del outbox queda en "sending" para siempre.
  const ctx = (e as { context?: unknown })?.context ?? {};
  const s = String((e as Error)?.message ?? "") + JSON.stringify(ctx, (_, v) => (typeof v === "bigint" ? v.toString() : v));
  const m = s.match(/"Custom"\s*:\s*(\d+)/) ?? s.match(/custom program error: 0x([0-9a-f]+)/i);
  if (!m) return null;
  return m[0].includes("0x") ? parseInt(m[1], 16) : Number(m[1]);
}

export function fromProgramError(e: unknown): ApiError | null {
  const code = programErrorCode(e);
  if (code == null || !PROGRAM_ERRORS[code]) return null;
  const [status, c, msg] = PROGRAM_ERRORS[code];
  return new ApiError(status, c, msg);
}

export function fail(e: unknown) {
  const err = e instanceof ApiError ? e : fromProgramError(e);
  if (err) return NextResponse.json({ error: { code: err.code, message: err.message } }, { status: err.status });
  console.error(e);
  return NextResponse.json({ error: { code: "INTERNAL", message: "Error interno" } }, { status: 500 });
}

export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const json = await req.json().catch(() => {
    throw new ApiError(400, "BAD_JSON", "Cuerpo inválido");
  });
  const r = schema.safeParse(json);
  if (!r.success) throw new ApiError(400, "VALIDATION", r.error.issues.map((i) => i.message).join("; "));
  return r.data;
}

/** Envuelve un handler: errores → respuesta JSON uniforme. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    try {
      return await fn(...args);
    } catch (e) {
      return fail(e);
    }
  };
}

export const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });

// bigint → string en las respuestas
export const ser = <T>(v: T): T => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x)));
