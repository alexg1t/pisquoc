# Security Checklist: PisquOC MVP (T083)

**Fecha**: 2026-11-27 · Revisión del código, no es una auditoría externa.

## Programa `pisquoc_escrow`

- [x] Todas las instrucciones que firma el operador validan `address = config.operator` (`Unauthorized`). Lo prueba `funds_only_go_to_pilot_or_donor`.
- [x] `approve` exige `payer == config.operator`. `crank_auto_approve` es permissionless, pero solo después de `review_deadline` (`DeadlineNotReached`).
- [x] Destinos fijos: `pilot` con `address = mission.pilot` (`WrongPilot`) y `donor` con `address = donation.donor` (`WrongDonor`). Las ATAs se derivan con `associated_token::authority`.
- [x] Seeds y bumps validados en `Mission`, `vault` (`token::authority = mission`), `Donation` (`has_one = mission`) y `Config`.
- [x] Mint fijado con `address = config.usdc_mint` en todas las cuentas de token.
- [x] Aritmética con `checked_*` y share en u128 (`MathOverflow`).
- [x] Repetir una acción no duplica: `deposit` usa una PDA por `donation_id`, `settled` impide reembolsar dos veces, y los estados bloquean una segunda aprobación (probado).
- [x] Con `demo = false` los plazos son exactamente las constantes (`InvalidDurations`).
- [x] `init_if_needed` solo en ATAs canónicas (sin riesgo de reinicializar cuentas del programa).
- [ ] Revisión por un tercero y `solana-verify` del build: pendiente (fuera de alcance para la hackathon).

## Web / API

- [x] Los secretos (`OPERATOR_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `POLLAR_SECRET_KEY`, `FIRECRAWL_API_KEY`, `CRON_SECRET`, `APP_SIGNING_SECRET`) solo se leen en módulos con `import "server-only"` (`lib/env.ts`, `lib/solana/client.ts`, `lib/supabase/server.ts`, etc.).
- [x] RLS activo en todas las tablas. anon solo hace SELECT en las tablas públicas. `profiles` y `follows` son deny-all. Las vistas exponen solo columnas públicas.
- [x] Todas las escrituras pasan por route handlers con `requireUser` (token Pollar verificado en el servidor con `/v3/tokens/verify`).
- [x] La dirección Solana del usuario solo se acepta si aparece en la respuesta verificada de Pollar (`addressInVerified`). Nunca se confía en el cliente.
- [x] Las donaciones reales se verifican en la cadena (`verifyPayment`: monto, mint, origen y destino) antes de `deposit`.
- [x] Los montos los calcula el servidor (intent HMAC con expiración, `payoutFor`, `proportionalShare`).
- [x] `/api/cron/*` exige `x-cron-secret`. Las rutas admin exigen `requireAdmin`.
- [x] Las subidas usan URLs firmadas que emite el servidor, con mime, tamaño (50 MB / 200 MB) y prefijo de ruta validados. El hash lo calcula el servidor.
- [x] El cliente RPC rechaza mainnet.
- [ ] **Login de demo** (`x-demo-user`): cualquiera puede actuar como un usuario `demo:*` si `DEMO_MODE` y `DEMO_LOGIN` están activos. **Apagarlos fuera de la demo.**
- [ ] Límite de peticiones en `/api/*`: no implementado (el ataque se limita a gastar fees de devnet del operador).
- [x] Un evento del outbox atascado en `sending` tras una caída del proceso se reintenta a los 5 min (`sending_at`); la firma se guarda antes de transmitir, así que no se duplica un envío que sí aterrizó.
