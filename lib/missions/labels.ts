// Etiquetas en español (FR-029, FR-036). Sin jerga cripto. Se traducen con t() (lib/i18n).
import type { Key } from "@/lib/i18n/en";

export const STATUS_LABEL: Record<string, Key> = {
  funding: "Esperando el pago",
  available: "Disponible para pilotos",
  in_flight: "En vuelo",
  in_review: "En revisión",
  processing_ortho: "Procesando ortomosaico",
  in_review_ortho: "Revisando ortomosaico",
  paid: "Pagada",
  partial: "Cerrada parcialmente",
  funding_failed: "Cerrada: fondos devueltos",
};

export const STATUS_TONE: Record<string, string> = {
  funding: "bg-accent/40 text-accent-foreground",
  available: "bg-primary/15 text-primary",
  in_flight: "bg-sky-100 text-sky-900",
  in_review: "bg-violet-100 text-violet-900",
  processing_ortho: "bg-sky-100 text-sky-900",
  in_review_ortho: "bg-violet-100 text-violet-900",
  paid: "bg-emerald-100 text-emerald-900",
  partial: "bg-orange-100 text-orange-900",
  funding_failed: "bg-rose-100 text-rose-900",
};

export const TYPE_LABEL: Record<string, Key> = { quick_report: "Reporte rápido", mapping: "Mapeo" };

export const EVENT_LABEL: Record<string, Key> = {
  donation: "Bono para el piloto",
  base_payment: "Pago del vuelo por el creador",
  take: "Un piloto tomó la misión",
  delivery: "Entrega del piloto",
  approval: "Aprobada y pagada al piloto",
  auto_approval: "Aprobada automáticamente (72 h) y pagada",
  rejection: "Entrega rechazada",
  expiry: "Plazo vencido",
  refund: "Devolución",
  reassignment: "Aporte pasado a otra misión",
  excess_refund: "Devolución de excedente",
  withdrawal_simulated: "Retiro a Yape/BCP (simulado)",
};

export const EVENT_STATUS_LABEL: Record<string, Key> = {
  pending: "En proceso",
  sending: "En proceso",
  confirmed: "Verificado",
  failed: "Falló",
  offchain: "Registrado",
};

export const PART_LABEL: Record<string, Key> = { single: "entrega", raw: "imágenes crudas", ortho: "ortomosaico" };
