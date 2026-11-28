"use client";

import { explorerAddress } from "@/lib/missions/types";
import { useT } from "@/lib/i18n";

const PROGRAM = process.env.NEXT_PUBLIC_PISQUOC_PROGRAM_ID || "TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw";
const OPERATOR = process.env.NEXT_PUBLIC_OPERATOR_ADDRESS;

export function SiteFooter() {
  const { t } = useT();
  return (
    <footer className="mt-12 border-t border-border bg-card/60">
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-8 text-sm text-muted-foreground sm:grid-cols-2 sm:px-6">
        <p>
          <span className="font-display text-base text-foreground">PisquOC</span>: <em>pisqu</em> {t("es pájaro en quechua.")}{" "}
          {t("Los fondos de cada misión viven en un depósito en garantía verificable: solo pueden ir al piloto asignado o volver a quien los puso.")}
        </p>
        <div className="space-y-1 sm:text-right">
          <p>
            {t("Programa del depósito:")}{" "}
            <a className="font-mono text-xs underline underline-offset-2" href={explorerAddress(PROGRAM)} target="_blank" rel="noreferrer">
              {PROGRAM.slice(0, 6)}…{PROGRAM.slice(-6)}
            </a>
          </p>
          {OPERATOR && (
            <p>
              {t("Operador:")}{" "}
              <a className="font-mono text-xs underline underline-offset-2" href={explorerAddress(OPERATOR)} target="_blank" rel="noreferrer">
                {OPERATOR.slice(0, 6)}…{OPERATOR.slice(-6)}
              </a>
            </p>
          )}
          <p>
            {t("Red de pruebas (devnet).")}{" "}
            {process.env.NEXT_PUBLIC_DEMO_FIAT_SIMULATED === "true"
              ? t("Los pagos con Yape/Plin y tarjeta son simulados en esta demo.")
              : t("Cuentas reales de prueba: los pagos usan USDC de devnet, sin valor.")}
          </p>
        </div>
      </div>
    </footer>
  );
}
