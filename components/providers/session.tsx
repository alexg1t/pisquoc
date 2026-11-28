"use client";

import { PollarProvider, usePollar } from "@pollar/react";
import "@pollar/react/styles.css";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { translateError } from "@/lib/i18n/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";

export type Profile = {
  id: string;
  display_name: string | null;
  solana_address: string;
  kyc_status: string;
  license_status: string;
  is_admin: boolean;
  role: "creator" | "member" | null;
  drones: string[];
};

type Session = {
  profile: Profile | null;
  loading: boolean;
  mode: "pollar" | "demo" | null;
  pollarAvailable: boolean;
  demoAvailable: boolean;
  /** Yape/Plin, tarjeta y retiro a soles simulados (solo demo). */
  fiatSimulated: boolean;
  /** fetch con la identidad del usuario (Pollar o demo). Lanza Error con el mensaje del servidor. */
  authFetch: <T = unknown>(url: string, init?: RequestInit & { json?: unknown }) => Promise<T>;
  loginPollar: () => void;
  loginDemo: (user: string) => void;
  logout: () => void;
  refresh: () => Promise<void>;
  sendPayment: ((p: { destination: string; amount: string; mint: string }) => Promise<string>) | null;
  /** Modal de saldo de Pollar (SOL y tokens de la wallet). Solo con sesión de Pollar. */
  openBalance: (() => void) | null;
};

const Ctx = createContext<Session | null>(null);
export const useSession = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession fuera de SessionProvider");
  return s;
};

const DEMO_KEY = "pisquoc-demo-user";
const DEMO_EVENT = "pisquoc-demo-change";
const subscribeDemo = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(DEMO_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(DEMO_EVENT, cb);
  };
};
const readDemo = () => localStorage.getItem(DEMO_KEY);
const PUBLISHABLE = process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY;
const DEMO = process.env.NEXT_PUBLIC_DEMO_LOGIN === "true";
const FIAT_SIM = process.env.NEXT_PUBLIC_DEMO_FIAT_SIMULATED === "true";

type PollarBridge = {
  token: string | null;
  address: string | null;
  open: () => void;
  logout: () => void;
  sendPayment: Session["sendPayment"];
  openBalance: () => void;
};

function Core({ children, pollar }: { children: ReactNode; pollar: PollarBridge | null }) {
  const { lang } = useT();
  const demoUser = useSyncExternalStore(subscribeDemo, readDemo, () => null);
  const setDemoUser = (u: string | null) => {
    if (u) localStorage.setItem(DEMO_KEY, u);
    else localStorage.removeItem(DEMO_KEY);
    window.dispatchEvent(new Event(DEMO_EVENT));
  };
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  const mode: Session["mode"] = demoUser ? "demo" : pollar?.token ? "pollar" : null;

  const authFetch = useCallback<Session["authFetch"]>(
    async (url, init = {}) => {
      const headers = new Headers(init.headers);
      if (demoUser) headers.set("x-demo-user", demoUser);
      else if (pollar?.token) {
        headers.set("authorization", `Bearer ${pollar.token}`);
        if (pollar.address) headers.set("x-solana-address", pollar.address);
      }
      let body = init.body;
      if (init.json !== undefined) {
        headers.set("content-type", "application/json");
        body = JSON.stringify(init.json);
      }
      const res = await fetch(url, { ...init, headers, body });
      if (res.status === 204) return undefined as never;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(translateError(lang, data?.error?.message, data?.error?.code));
      return data;
    },
    [demoUser, pollar, lang],
  );

  const refresh = useCallback(async () => setNonce((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    const load = mode
      ? authFetch<{ profile: Profile }>("/api/session", { method: "POST", json: {} })
          .then((r) => r.profile)
          .catch((e: Error) => {
            toast.error(e.message, { id: "session" });
            return null;
          })
      : Promise.resolve(null);
    void load.then((p) => {
      if (!alive) return;
      setProfile(p);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [mode, authFetch, nonce]);

  const value = useMemo<Session>(
    () => ({
      profile,
      loading,
      mode,
      pollarAvailable: !!pollar,
      demoAvailable: DEMO,
      fiatSimulated: FIAT_SIM,
      authFetch,
      loginPollar: () => pollar?.open(),
      loginDemo: (u) => setDemoUser(u),
      logout: () => {
        setDemoUser(null);
        pollar?.logout();
        setProfile(null);
      },
      refresh,
      sendPayment: mode === "pollar" ? pollar?.sendPayment ?? null : null,
      openBalance: mode === "pollar" ? pollar?.openBalance ?? null : null,
    }),
    [profile, loading, mode, pollar, authFetch, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function PollarBridgeProvider({ children }: { children: ReactNode }) {
  const p = usePollar();
  const { t } = useT();
  const [token, setToken] = useState<string | null>(null);
  const client = p.getClient();

  useEffect(() => {
    const read = () => {
      const s = client.getAuthState();
      setToken(s.step === "authenticated" ? s.session.token.accessToken : null);
    };
    read();
    return client.onAuthStateChange(read);
  }, [client]);

  // `chain` es opcional en WalletInfo; sin él, una dirección base58 es la de Solana (la app solo usa SOLANA).
  const solana = p.wallets.find((w) => w.chain === "SOLANA") ?? p.wallets.find((w) => !w.chain && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w.address));
  const address = solana?.address ?? null;
  const bridge = useMemo<PollarBridge>(
    () => ({
      token,
      address,
      open: p.openLoginModal,
      openBalance: p.openWalletBalanceModal,
      logout: () => void client.logout(),
      sendPayment: async ({ destination, amount, mint }) => {
        const out = await client.sendPayment({ chain: "SOLANA", destination, amount, mint });
        if (out.status === "success" || out.status === "pending") return out.hash;
        throw new Error(out.status === "error" ? t("El pago no se pudo completar") : t("El pago requiere confirmación adicional"));
      },
    }),
    [token, address, p.openLoginModal, p.openWalletBalanceModal, client, t],
  );
  return <Core pollar={bridge}>{children}</Core>;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  if (!PUBLISHABLE) return <Core pollar={null}>{children}</Core>;
  return (
    <PollarProvider client={{ apiKey: PUBLISHABLE }}>
      <PollarBridgeProvider>{children}</PollarBridgeProvider>
    </PollarProvider>
  );
}
