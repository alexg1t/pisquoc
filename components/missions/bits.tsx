"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { STATUS_LABEL, STATUS_TONE, TYPE_LABEL } from "@/lib/missions/labels";
import { formatPen, formatUsd } from "@/lib/money";
import { baseOf, bonusOf, type Mission } from "@/lib/missions/types";
import { useT } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/en";

export function StatusBadge({ status }: { status: string }) {
  const { t } = useT();
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", STATUS_TONE[status] ?? "bg-muted")}>
      {STATUS_LABEL[status] ? t(STATUS_LABEL[status]) : status}
    </span>
  );
}

export function TypeBadge({ type, demo }: { type: string; demo?: boolean }) {
  const { t } = useT();
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      {TYPE_LABEL[type] ? t(TYPE_LABEL[type]) : type}
      {demo && <span className="rounded bg-foreground px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-background">demo</span>}
    </span>
  );
}

/** Hora actual que se actualiza cada `ms` (evita llamar Date.now() en el render). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Cuenta regresiva hacia un plazo (FR-026). */
export function Countdown({ at, label }: { at: string; label?: Key }) {
  const { t } = useT();
  const now = useNow();
  const ms = Date.parse(at) - now;
  const expired = ms <= 0;
  const soon = !expired && ms < 3600_000;
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const text = expired ? t("vencido") : d > 0 ? `${d} d ${h} h` : h > 0 ? `${h} h ${m} min` : `${m} min ${sec} s`;
  return (
    <span className={cn("inline-flex items-baseline gap-1.5 tabular-nums", expired && "text-rose-700", soon && "text-orange-700")} aria-live="polite">
      {label && <span className="text-xs text-muted-foreground">{t(label)}:</span>}
      <span className="font-medium">{text}</span>
    </span>
  );
}

/** Pago al piloto: base del creador + bonos de los miembros. */
export function PayBar({ m, bonuses }: { m: Mission; bonuses?: number }) {
  const { t } = useT();
  const total = BigInt(m.goal_usdc) + bonusOf(m);
  const paid = baseOf(m) > 0n;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-2xl">{formatUsd(total)}</span>
        <span className="text-sm text-muted-foreground">
          {formatPen(total)} <span className="hidden sm:inline">{t("para el piloto")}</span>
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        {t("Pago base")} {formatUsd(m.goal_usdc)}
        {!paid && ` (${t("pendiente")})`} · {t("Bono")} <span className="font-medium text-foreground">{formatUsd(bonusOf(m))}</span>
        {bonuses !== undefined && bonuses > 0 && ` (${bonuses} ${bonuses === 1 ? t("aporte") : t("aportes")})`}
      </p>
    </div>
  );
}

export function Money({ v }: { v: string | bigint | number | null | undefined }) {
  return <span className="tabular-nums">{v == null ? "—" : formatUsd(v)}</span>;
}
