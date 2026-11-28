"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/providers/session";
import { cn } from "@/lib/utils";

const DEMO_USERS = [
  { id: "demo:admin", label: "Admin demo" },
  { id: "demo:creadora", label: "Rosa · creadora" },
  { id: "demo:piloto", label: "Diego · vuela y dona" },
  { id: "demo:donante", label: "Lucía · vuela y dona" },
];

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2" aria-label="PisquOC, inicio">
      {/* pisqu = pájaro en quechua */}
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <circle cx="16" cy="16" r="15" className="fill-primary" />
        <path d="M6 18c4-1 7-5 10-5s6 4 10 5c-3 2-6 3-10 3s-7-1-10-3z" className="fill-accent" />
        <circle cx="16" cy="12" r="2" className="fill-primary-foreground" />
      </svg>
      <span className="font-display text-xl tracking-tight">
        Pisqu<span className="text-primary">OC</span>
      </span>
    </Link>
  );
}

export function SiteHeader() {
  const s = useSession();
  const path = usePathname();
  const [picking, setPicking] = useState(false);
  // Creador: crea y revisa. Miembro: vuela y dona desde su panel. Sin sesión: los dos caminos.
  const canCreate = !s.profile || s.profile.role === "creator" || s.profile.is_admin;
  const nav = [
    { href: "/", label: "Mapa" },
    ...(canCreate ? [{ href: "/missions/new", label: "Crear misión" }] : []),
    { href: "/me", label: s.profile ? "Mi panel" : "Pilotos y donantes" },
    ...(s.profile?.is_admin ? [{ href: "/admin", label: "Admin" }] : []),
  ];
  return (
    <header className="border-b border-border bg-card/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <Logo />
        <nav className="flex flex-1 flex-wrap gap-1 text-sm" aria-label="Principal">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={cn("rounded-md px-2.5 py-1.5 hover:bg-muted", path === n.href && "bg-muted font-medium")}
              aria-current={path === n.href ? "page" : undefined}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {s.profile || s.mode ? (
            // Con sesión de Pollar pero sin perfil (error al vincular) también se puede salir.
            <>
              <span className="text-sm">
                {s.profile?.display_name ?? "Tu cuenta"}
                {s.mode === "demo" && <span className="ml-1 text-xs text-muted-foreground">(demo)</span>}
              </span>
              {s.openBalance && (
                <Button variant="outline" size="sm" onClick={s.openBalance}>
                  Mi saldo
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={s.logout}>
                Salir
              </Button>
            </>
          ) : (
            <>
              {s.pollarAvailable && (
                <Button size="sm" onClick={s.loginPollar}>
                  Iniciar sesión
                </Button>
              )}
              {s.demoAvailable && (
                <div className="relative">
                  <Button size="sm" variant={s.pollarAvailable ? "outline" : "default"} onClick={() => setPicking((v) => !v)} aria-expanded={picking}>
                    Entrar a la demo
                  </Button>
                  {picking && (
                    <ul className="absolute right-0 z-[2000] mt-1 w-52 rounded-lg border border-border bg-popover p-1 shadow-lg">
                      {DEMO_USERS.map((u) => (
                        <li key={u.id}>
                          <button
                            type="button"
                            className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                            onClick={() => {
                              s.loginDemo(u.id);
                              setPicking(false);
                            }}
                          >
                            {u.label}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
