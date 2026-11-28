"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/providers/session";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

const OPTIONS = [
  {
    role: "creator",
    title: "Creo misiones",
    text: "Soy una comunidad, municipio u organización. Pago el vuelo completo, reviso la entrega y apruebo el pago al piloto.",
  },
  {
    role: "member",
    title: "Vuelo y dono",
    text: "Tomo misiones con mi dron y cobro al entregar. También puedo sumar bonos a las misiones de otros pilotos.",
  },
] as const;

/** Primera vez que entra alguien: elige su rol. Se guarda una sola vez (después lo cambia un admin). */
export function RoleChooser() {
  const s = useSession();
  const { t } = useT();
  const [pick, setPick] = useState<"creator" | "member" | null>(null);
  const [busy, setBusy] = useState(false);
  if (!s.profile || s.profile.role) return null;

  async function save() {
    if (!pick) return;
    setBusy(true);
    try {
      await s.authFetch("/api/profile/role", { method: "PUT", json: { role: pick } });
      await s.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4" role="dialog" aria-modal="true" aria-labelledby="role-title">
      <div className="w-full max-w-xl space-y-5 rounded-2xl border border-border bg-card p-6 shadow-lg">
        <div className="space-y-1">
          <h2 id="role-title" className="font-display text-2xl">{t("¿Cómo vas a usar PisquOC?")}</h2>
          <p className="text-sm text-muted-foreground">{t("Lo eliges una sola vez. Si te equivocas, un administrador puede cambiarlo.")}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {OPTIONS.map((o) => (
            <button
              key={o.role}
              type="button"
              onClick={() => setPick(o.role)}
              aria-pressed={pick === o.role}
              className={cn("space-y-1 rounded-xl border p-4 text-left text-sm transition", pick === o.role ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}
            >
              <span className="block font-medium">{t(o.title)}</span>
              <span className="text-muted-foreground">{t(o.text)}</span>
            </button>
          ))}
        </div>
        <Button className="w-full" size="lg" disabled={!pick || busy} onClick={save}>
          {busy ? t("Guardando…") : t("Continuar")}
        </Button>
      </div>
    </div>
  );
}
