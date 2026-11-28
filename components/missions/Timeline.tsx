"use client";

import { EVENT_LABEL, EVENT_STATUS_LABEL, PART_LABEL } from "@/lib/missions/labels";
import { explorerTx, type MissionEvent } from "@/lib/missions/types";
import { formatUsd } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

/** Línea de tiempo pública (FR-028). Lo técnico queda solo en el enlace de verificación. */
export function Timeline({ events, creatorId }: { events: MissionEvent[]; creatorId?: string }) {
  const { t, locale } = useT();
  const paying = new Set(events.filter((e) => e.type === "approval" && ["pending", "sending"].includes(e.status)).map((e) => e.id));
  if (!events.length) return <p className="text-sm text-muted-foreground">{t("Todavía no hay movimientos.")}</p>;
  return (
    <ol className="relative space-y-4 border-l border-border pl-5">
      {events.map((e) => {
        const p = e.payload ?? {};
        const extra = [
          p.part && PART_LABEL[String(p.part)] ? t(PART_LABEL[String(p.part)]) : null,
          p.source === "simulated" ? t("pago simulado (demo)") : null,
          p.reason ? `${t("motivo:")} ${String(p.reason)}` : null,
          e.actor_id == null && ["expiry", "auto_approval"].includes(e.type) ? t("ejecutado por el sistema o por terceros") : null,
          e.type === "refund" && p.auto ? t("automática") : null,
        ].filter(Boolean);
        return (
          <li key={e.id} className="relative">
            <span
              className={cn(
                "absolute -left-[27px] top-1 size-3 rounded-full border-2 border-background",
                e.status === "confirmed" || e.status === "offchain" ? "bg-primary" : e.status === "failed" ? "bg-rose-500" : "bg-accent",
              )}
              aria-hidden
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="font-medium">
                {(() => {
                  if (paying.has(e.id)) return t("Pago en proceso");
                  const label = e.type === "donation" && e.actor_id === creatorId ? EVENT_LABEL.base_payment : EVENT_LABEL[e.type];
                  return label ? t(label) : e.type;
                })()}
                {e.amount_usdc && <span className="ml-2 tabular-nums text-muted-foreground">{formatUsd(e.amount_usdc)}</span>}
              </p>
              <time className="text-xs text-muted-foreground" dateTime={e.created_at}>
                {new Date(e.created_at).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" })}
              </time>
            </div>
            {extra.length > 0 && <p className="text-sm text-muted-foreground">{extra.join(" · ")}</p>}
            <p className="mt-0.5 text-xs">
              <span className={cn(e.status === "failed" && "text-rose-700")}>{EVENT_STATUS_LABEL[e.status] ? t(EVENT_STATUS_LABEL[e.status]) : e.status}</span>
              {e.tx_signature && (
                <>
                  {" · "}
                  <a className="underline underline-offset-2 hover:text-primary" href={explorerTx(e.tx_signature)} target="_blank" rel="noreferrer">
                    {t("Verificar en el registro público")}
                  </a>
                </>
              )}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
