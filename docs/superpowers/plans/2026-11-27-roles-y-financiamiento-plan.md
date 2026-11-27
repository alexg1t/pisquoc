# Plan: roles y financiamiento por el creador

Diseño: `docs/superpowers/specs/2026-11-27-roles-y-financiamiento-design.md`. Cada paso deja el repo compilando.

1. **Programa** (`anchor/programs/pisquoc_escrow/src/lib.rs`): `Mission.take_deadline/take_secs`, `Durations.take`,
   `FUNDING_SECS = 3_600`, `TAKE_SECS = 604_800`, reglas nuevas de `deposit`, reinicio del plazo al volver a
   `Available`, caso nuevo de `crank_expire`, `reassign` como bono, error `PilotCannotDonate`.
   Tests LiteSVM en `tests/escrow.rs` (lista del diseño). En WSL: `anchor build && cargo test`.
2. **Devnet**: `anchor deploy --provider.cluster devnet` (o `solana program extend` si el `.so` creció). Luego
   `npm run codegen` y revisar `lib/solana/instructions.ts` (`STANDARD_DURATIONS`, argumentos nuevos).
3. **Base**: migración `0007_roles_take_deadline.sql` (rol, `take_deadline`, `failed_at`, `mission_balances` con
   base/bono) con el MCP; mismo SQL al final de `supabase/setup.sql`.
4. **Librerías**: `lib/env.ts` (seis duraciones de demo), tipos de perfil y misión, `lib/solana/sync.ts`
   (`take_deadline`, `failed_at`), `lib/missions/service.ts` (estados abiertos, base/bono), regla pura de devoluciones
   automáticas con su test vitest.
5. **API**: `PUT /api/profile/role`, rol en `/api/admin/profiles/[id]`, permisos por rol, creación con pago del creador,
   intención y depósito de donaciones, reasignación, tick (vencimiento de toma y devoluciones automáticas), seed demo.
6. **Interfaz**: elegir rol, menú por rol, `/me` con pestañas Pilotar y Donar (`/pilot` redirige), formulario "Crear y
   pagar", ficha de misión con base + bono y "Sumar un bono", textos de estado y de la home.
7. **Documentos**: `spec.md` (US1, US4, US6), `data-model.md`, README (guion de demo, `DEMO_DURATIONS`).
8. **Verificar y desplegar**: `npm test`, `tsc`, lint, `next build`; `DEMO_DURATIONS` en Vercel; `vercel --prod`;
   smoke en devnet (misión rápida con bono pagada; misión que vence sin piloto y se devuelve sola).
