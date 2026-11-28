"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/providers/session";
import { useT } from "@/lib/i18n";

type Pending = { id: string; display_name: string; email: string | null; kyc_status: string; license_status: string; license_url: string | null };
type User = { id: string; display_name: string | null; email: string | null; role: "creator" | "member" | null };

export default function AdminPage() {
  const s = useSession();
  const { t } = useT();
  const [pending, setPending] = useState<Pending[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!s.profile?.is_admin) return;
    try {
      const [p, u] = await Promise.all([
        s.authFetch<{ profiles: Pending[] }>("/api/admin/pending"),
        s.authFetch<{ profiles: User[] }>("/api/admin/profiles"),
      ]);
      setPending(p.profiles);
      setUsers(u.profiles);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, [s]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga al montar; el setState ocurre tras el await
    void load();
  }, [load]);

  if (!s.profile?.is_admin) return <p className="text-muted-foreground">{t("Solo para administradores.")}</p>;

  async function post(url: string, json: unknown, ok: string) {
    setBusy(true);
    try {
      await s.authFetch(url, { method: "POST", json });
      toast.success(ok);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <h1 className="font-display text-3xl">{t("Administración")}</h1>
      {s.demoAvailable && (
      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="font-medium">Demo</h2>
        <p className="text-sm text-muted-foreground">
          {t("Crea los usuarios demo, alertas de respaldo y dos misiones demo financiadas en el depósito (plazos de minutos).")}
        </p>
        <Button disabled={busy} onClick={() => post("/api/admin/demo/seed", {}, t("Demo cargada"))}>
          {busy ? t("Cargando…") : t("Cargar demo")}
        </Button>
      </section>
      )}
      <section className="space-y-3">
        <h2 className="font-display text-2xl">{t("Verificaciones pendientes")}</h2>
        {pending.length === 0 && <p className="text-sm text-muted-foreground">{t("No hay pendientes.")}</p>}
        <ul className="space-y-2">
          {pending.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 text-sm">
              <span>
                {p.display_name} {p.email && <span className="text-muted-foreground">· {p.email}</span>}
              </span>
              <span className="flex flex-wrap gap-2">
                {p.kyc_status === "pending" && (
                  <>
                    <Button size="sm" onClick={() => post(`/api/admin/profiles/${p.id}`, { kyc: "simulated_approved" }, t("KYC aprobado (simulado)"))}>
                      {t("Aprobar KYC (simulado)")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => post(`/api/admin/profiles/${p.id}`, { kyc: "rejected" }, t("KYC rechazado"))}>
                      {t("Rechazar KYC")}
                    </Button>
                  </>
                )}
                {p.license_status === "pending" && (
                  <>
                    {p.license_url && (
                      <a className="underline" href={p.license_url} target="_blank" rel="noreferrer">
                        {t("Ver licencia")}
                      </a>
                    )}
                    <Button size="sm" onClick={() => post(`/api/admin/profiles/${p.id}`, { license: "verified" }, t("Licencia verificada"))}>
                      {t("Verificar licencia")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => post(`/api/admin/profiles/${p.id}`, { license: "rejected" }, t("Licencia rechazada"))}>
                      {t("Rechazar")}
                    </Button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-3">
        <h2 className="font-display text-2xl">{t("Usuarios")}</h2>
        <ul className="space-y-2">
          {users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 text-sm">
              <span>
                {u.display_name ?? t("Sin nombre")} {u.email && <span className="text-muted-foreground">· {u.email}</span>}
              </span>
              <label className="flex items-center gap-2">
                <span className="text-muted-foreground">{t("Rol")}</span>
                <select
                  className="rounded-md border border-border bg-background px-2 py-1"
                  value={u.role ?? ""}
                  disabled={busy}
                  onChange={(e) => post(`/api/admin/profiles/${u.id}`, { role: e.target.value }, t("Rol actualizado"))}
                >
                  <option value="" disabled>{t("Sin elegir")}</option>
                  <option value="creator">{t("Creador")}</option>
                  <option value="member">{t("Miembro")}</option>
                </select>
              </label>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
