"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/components/providers/session";
import { formatPen, formatUsd, toBase } from "@/lib/money";
import type { Mission } from "@/lib/missions/types";
import { useT } from "@/lib/i18n";

type Intent = { intentId: string; maxUsdc: string; amountUsdc: string; capped: boolean; destination: string; mint: string };

/**
 * mode "base": el creador paga el vuelo completo (monto fijo = pago base) y la misión queda disponible.
 * mode "bonus": un miembro suma un bono para el piloto, sin tope.
 */
export function DonateDialog({ m, onDone, mode, defaultOpen = false }: { m: Mission; onDone: () => void; mode: "base" | "bonus"; defaultOpen?: boolean }) {
  const s = useSession();
  const { t } = useT();
  const [open, setOpen] = useState(defaultOpen);
  const [amount, setAmount] = useState("5");
  const [busy, setBusy] = useState<string | null>(null);
  const base = mode === "base";

  async function pay(method: "pollar" | "fiat_simulado", label: string) {
    let value: bigint;
    try {
      value = base ? BigInt(m.goal_usdc) : toBase(amount);
    } catch {
      return toast.error(t("Monto inválido"));
    }
    setBusy(label);
    try {
      const intent = await s.authFetch<Intent>(`/api/missions/${m.id}/donations/intent`, {
        method: "POST",
        json: { method, amountUsdc: value.toString() },
      });
      if (intent.capped) toast.info(t("El bono máximo por aporte es {max}: se enviará eso", { max: formatUsd(intent.maxUsdc) }));
      let paymentSignature: string | undefined;
      if (method === "pollar") {
        if (!s.sendPayment) throw new Error(t("Inicia sesión con tu cuenta para pagar"));
        paymentSignature = await s.sendPayment({ destination: intent.destination, amount: intent.amountUsdc, mint: intent.mint });
      }
      await s.authFetch(`/api/missions/${m.id}/donations`, { method: "POST", json: { intentId: intent.intentId, method, paymentSignature } });
      toast.success(base ? t("Pago recibido: la misión ya está disponible para los pilotos") : t("¡Gracias! Tu bono quedó en el depósito en garantía"));
      setOpen(false);
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="lg" className="w-full" />}>{base ? t("Pagar el vuelo") : t("Sumar un bono para el piloto")}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{base ? t("Pagar «{title}»", { title: m.title }) : t("Bono para «{title}»", { title: m.title })}</DialogTitle>
          <DialogDescription>
            {base
              ? t("Pagas el vuelo completo: {usd} ({pen}). Queda en un depósito en garantía y solo puede ir al piloto o volver a ti si la misión no se completa.", { usd: formatUsd(m.goal_usdc), pen: formatPen(m.goal_usdc) })
              : t("Tu bono se suma al pago del piloto. Queda en un depósito en garantía y vuelve a ti si la misión no se completa.")}
          </DialogDescription>
        </DialogHeader>
        {!s.profile ? (
          <p className="text-sm">{s.demoAvailable ? t("Inicia sesión (o entra a la demo) para pagar.") : t("Inicia sesión para pagar.")}</p>
        ) : (
          <div className="space-y-4">
            {!base && (
              <div className="space-y-1.5">
                <Label htmlFor="amount">{t("Bono (USD)")}</Label>
                <Input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
            )}
            <div className="grid gap-2">
              {s.sendPayment && (
                <Button disabled={!!busy} onClick={() => pay("pollar", "pollar")}>
                  {busy === "pollar" ? t("Procesando…") : t("Pagar con mi cuenta")}
                </Button>
              )}
              {s.fiatSimulated && (
                <>
                  <Button variant="outline" disabled={!!busy} onClick={() => pay("fiat_simulado", "yape")}>
                    {busy === "yape" ? t("Procesando…") : t("Pagar con Yape / Plin")}
                    <span className="ml-1 rounded bg-muted px-1.5 text-[10px] uppercase">{t("simulación")}</span>
                  </Button>
                  <Button variant="outline" disabled={!!busy} onClick={() => pay("fiat_simulado", "card")}>
                    {busy === "card" ? t("Procesando…") : t("Pagar con tarjeta")}
                    <span className="ml-1 rounded bg-muted px-1.5 text-[10px] uppercase">{t("simulación")}</span>
                  </Button>
                </>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {s.fiatSimulated
                ? t("Yape, Plin y tarjeta están simulados: el proveedor de pagos aún no opera en Perú. El depósito en el programa sí es real (red de pruebas).")
                : <>{t("Red de pruebas (devnet): pagas con USDC de prueba de tu wallet")} (<span className="break-all font-mono">{s.profile.solana_address}</span>){" "}
                    {t("y la comisión se paga en SOL. Consíguelos gratis en")}{" "}
                    <a className="underline underline-offset-2" href="https://faucet.circle.com" target="_blank" rel="noreferrer">faucet.circle.com</a>{" "}
                    {t("(USDC, red Solana Devnet) y")}{" "}
                    <a className="underline underline-offset-2" href="https://faucet.solana.com" target="_blank" rel="noreferrer">faucet.solana.com</a>{" "}
                    {t("(SOL, Devnet).")}</>}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
