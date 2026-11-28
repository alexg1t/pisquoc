"use client";

import { useEffect, useRef, useState } from "react";
import { sb } from "@/lib/supabase/browser";

export const supabaseConfigured = () => !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Lectura pública con refresco opcional cada `everyMs`. `deps` define cuándo recargar. */
export function usePublic<T>(load: () => PromiseLike<{ data: T | null; error: unknown }>, deps: unknown[], everyMs?: number) {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({
    data: null,
    error: supabaseConfigured() ? null : "Falta configurar Supabase (.env.local)",
  });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const key = JSON.stringify(deps);

  useEffect(() => {
    if (!supabaseConfigured()) return;
    let alive = true;
    const run = () =>
      Promise.resolve(loadRef.current()).then((r) => {
        if (!alive) return;
        if (r.error) setState((s) => ({ ...s, error: "No se pudieron cargar los datos" }));
        else setState({ data: r.data, error: null });
      });
    void run();
    const t = everyMs ? setInterval(run, everyMs) : undefined;
    return () => {
      alive = false;
      if (t) clearInterval(t);
    };
  }, [key, everyMs, tick]);

  return { data: state.data, error: state.error, reload: () => setTick((n) => n + 1) };
}

export const q = () => sb();
