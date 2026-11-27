"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/components/providers/session";
import { formatPen, formatUsd, fromBase, toBase } from "@/lib/money";
import type { Mission } from "@/lib/missions/types";

type Intent = { intentId: string; maxUsdc: string; amountUsdc: string; capped: boolean; destination: string; mint: string };

export function DonateDialog({ m, onDone }: { m: Mission; onDone: () => void }) {
  const s = useSession();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("5");
  const [busy, setBusy] = useState<string | null>(null);
  const left = BigInt(m.goal_usdc) - BigInt(m.funded_usdc);

  async function donate(method: "pollar" | "fiat_simulado", label: string) {
    let base: bigint;
    try {
      base = toBase(amount);
    } catch {
      return toast.error("Monto inválido");
    }
    setBusy(label);
    try {
      const intent = await s.authFetch<Intent>(`/api/missions/${m.id}/donations/intent`, {
        method: "POST",
        json: { method, amountUsdc: base.toString() },
      });
      if (intent.capped) toast.info(`Solo faltaban ${formatUsd(intent.amountUsdc)}: se donará eso`);
      let paymentSignature: string | undefined;
      if (method === "pollar") {
        if (!s.sendPayment) throw new Error("Inicia sesión con tu cuenta para pagar");
        paymentSignature = await s.sendPayment({ destination: intent.destination, amount: intent.amountUsdc, mint: intent.mint });
      }
      await s.authFetch(`/api/missions/${m.id}/donations`, { method: "POST", json: { intentId: intent.intentId, method, paymentSignature } });
      toast.success("¡Gracias! Tu donación quedó registrada en el depósito en garantía");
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
      <DialogTrigger render={<Button size="lg" className="w-full" disabled={m.status !== "funding"} />}>
        {m.status === "funding" ? "Donar a esta misión" : "Ya no recibe donaciones"}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Donar a «{m.title}»</DialogTitle>
          <DialogDescription>
            Faltan {formatUsd(left)} ({formatPen(left)}). Tu aporte queda en un depósito en garantía y solo puede ir al piloto
            o volver a ti si la misión no se completa.
          </DialogDescription>
        </DialogHeader>
        {!s.profile ? (
          <p className="text-sm">Inicia sesión (o entra a la demo) para donar.</p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="amount">Monto (USD)</Label>
              <Input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <p className="text-xs text-muted-foreground">Máximo: {fromBase(left)} USD</p>
            </div>
            <div className="grid gap-2">
              {s.sendPayment && (
                <Button disabled={!!busy} onClick={() => donate("pollar", "pollar")}>
                  {busy === "pollar" ? "Procesando…" : "Donar con mi cuenta"}
                </Button>
              )}
              <Button variant="outline" disabled={!!busy} onClick={() => donate("fiat_simulado", "yape")}>
                {busy === "yape" ? "Procesando…" : "Pagar con Yape / Plin"}
                <span className="ml-1 rounded bg-muted px-1.5 text-[10px] uppercase">simulación</span>
              </Button>
              <Button variant="outline" disabled={!!busy} onClick={() => donate("fiat_simulado", "card")}>
                {busy === "card" ? "Procesando…" : "Pagar con tarjeta"}
                <span className="ml-1 rounded bg-muted px-1.5 text-[10px] uppercase">simulación</span>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Yape, Plin y tarjeta están simulados: el proveedor de pagos aún no opera en Perú. El depósito en el programa sí es
              real (red de pruebas).
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
