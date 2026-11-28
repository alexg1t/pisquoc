"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { toast } from "sonner";
import { Countdown } from "@/components/missions/bits";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/components/providers/session";
import { useT } from "@/lib/i18n";
import { q, usePublic } from "@/lib/missions/hooks";
import { PART_LABEL } from "@/lib/missions/labels";
import { publicFileUrl, type Delivery, type Mission } from "@/lib/missions/types";
import { formatUsd } from "@/lib/money";

export default function ReviewPage({ params }: { params: Promise<{ deliveryId: string }> }) {
  const { deliveryId } = use(params);
  const s = useSession();
  const { t } = useT();
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const d = usePublic<Delivery & { missions: Mission }>(
    () => q().from("deliveries").select("*, delivery_files(*), missions(*)").eq("id", deliveryId).single(),
    [deliveryId],
  );
  const delivery = d.data;
  if (!delivery) return <div className="h-64 animate-pulse rounded-xl bg-muted" />;
  const m = delivery.missions;
  const isCreator = s.profile?.id === m.creator_id;
  const payout = delivery.part === "raw" ? BigInt(m.funded_usdc) / 2n : BigInt(m.funded_usdc) - BigInt(m.paid_usdc);

  async function review(decision: "approve" | "reject") {
    if (decision === "reject" && !reason.trim()) return toast.error(t("Escribe el motivo del rechazo"));
    setBusy(true);
    try {
      await s.authFetch(`/api/deliveries/${delivery!.id}/review`, { method: "POST", json: { decision, reason: reason || undefined } });
      toast.success(decision === "approve" ? t("Aprobada: el pago salió del depósito al piloto") : t("Rechazada: el piloto puede reenviar una vez"));
      router.push(`/missions/${m.id}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href={`/missions/${m.id}`} className="text-sm underline">
        ← {m.title}
      </Link>
      <h1 className="font-display text-3xl">{t("Revisar")} {PART_LABEL[delivery.part] ? t(PART_LABEL[delivery.part]) : delivery.part}</h1>
      {m.review_deadline && (
        <p className="text-sm">
          <Countdown at={m.review_deadline} label="Si no respondes, se aprueba sola en" />
        </p>
      )}
      {delivery.note && <p className="rounded-lg bg-card p-4">{delivery.note}</p>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {delivery.delivery_files?.map((f) => (
          <li key={f.id} className="space-y-1">
            <a href={publicFileUrl(f.storage_path)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-border">
              {f.mime.startsWith("image/") && f.mime !== "image/tiff" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={publicFileUrl(f.storage_path)} alt={`${t("Archivo")} ${f.kind}`} className="aspect-square w-full object-cover" />
              ) : (
                <span className="flex aspect-square items-center justify-center bg-muted text-sm">{f.kind}</span>
              )}
            </a>
            <p className="truncate font-mono text-[10px] text-muted-foreground" title={f.sha256}>
              {t("huella")} {f.sha256}
            </p>
          </li>
        ))}
      </ul>
      {!isCreator ? (
        <p className="text-sm text-muted-foreground">{t("Solo quien creó la misión puede revisar esta entrega.")}</p>
      ) : delivery.review_status !== "pending" ? (
        <p className="text-sm">{t("Esta entrega ya fue revisada.")}</p>
      ) : (
        <div className="space-y-4 rounded-xl border border-border bg-card p-5">
          <Button size="lg" disabled={busy} onClick={() => review("approve")}>
            {t("Aprobar y pagar {amount} al piloto", { amount: formatUsd(payout) })}
          </Button>
          <div className="space-y-1.5">
            <Label htmlFor="reason">{t("Motivo del rechazo")}</Label>
            <Textarea id="reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("Qué falta o qué hay que corregir")} />
            <Button variant="destructive" disabled={busy} onClick={() => review("reject")}>
              {t("Rechazar")}
            </Button>
            <p className="text-xs text-muted-foreground">{t("Primer rechazo: el piloto puede reenviar una vez. Segundo rechazo: la misión vuelve a quedar disponible.")}</p>
          </div>
        </div>
      )}
    </div>
  );
}
