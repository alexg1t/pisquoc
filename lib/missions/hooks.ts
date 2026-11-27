"use client";

import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase/browser";

export const supabaseConfigured = () => !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Lectura pública con refresco opcional cada `everyMs`. */
export function usePublic<T>(load: () => PromiseLike<{ data: T | null; error: unknown }>, deps: unknown[], everyMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps);
  const reload = useCallback(async () => {
    if (!supabaseConfigured()) {
      setError("Falta configurar Supabase (.env.local)");
      return;
    }
    const r = await run();
    if (r.error) setError("No se pudieron cargar los datos");
    else {
      setData(r.data);
      setError(null);
    }
  }, [run]);
  useEffect(() => {
    void reload();
    if (!everyMs) return;
    const t = setInterval(() => void reload(), everyMs);
    return () => clearInterval(t);
  }, [reload, everyMs]);
  return { data, error, reload };
}

export const q = () => sb();
