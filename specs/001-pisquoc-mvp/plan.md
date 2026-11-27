# Implementation Plan: PisquOC MVP

**Branch**: `001-pisquoc-mvp` | **Date**: 2026-11-27 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-pisquoc-mvp/spec.md`

## Summary

PisquOC es una web app donde se crean misiones de dron para GRD en Perú, los donantes las financian
y los pilotos las vuelan y cobran. Cada donación, entrega, aprobación, pago y reembolso queda en un
memo firmado por la tesorería en Solana devnet, que cualquiera puede verificar.

Enfoque técnico:
- Una sola app Next.js en Vercel, con Supabase (Postgres + RLS, Storage, pg_cron + pg_net).
- Pollar para login, wallets gestionadas y donaciones con fee patrocinado.
- Una wallet tesorería propia que firma los pagos y los memos con `@solana/kit`.
- Una máquina de estados pura en TypeScript, con idempotencia garantizada por la DB.
- Firecrawl para las alertas.

La investigación (research R1) confirmó que Pollar **no** tiene rampas para Perú, ni memos, ni
envíos de tesorería en Solana. Esas partes se cubren con simulaciones etiquetadas y con la
tesorería propia.

## Technical Context

**Language/Version**: TypeScript 5 sobre Node.js 20.18+.

**Primary Dependencies**:
- Next.js (App Router), React, Tailwind, shadcn/ui.
- `@pollar/core` y `@pollar/react` (0.12.x).
- `@supabase/supabase-js`.
- `@solana/kit` 8, `@solana-program/memo`, `@solana-program/token`.
- `react-leaflet`, `leaflet`, `@geoman-io/leaflet-geoman-free`, `@turf/area`.
- `@mendable/firecrawl-js`.

**Storage**: Supabase Postgres (ver data-model.md) y Supabase Storage (buckets `deliveries`
público de solo lectura, y `licenses` privado).

**Testing**: Vitest, solo para la lógica pura de dinero y estados (constitución VII).

**Target Platform**: navegador moderno de escritorio y móvil. Serverless en Vercel. Solana devnet.

**Project Type**: web app, un solo proyecto Next.js.

**Performance Goals**:
- Un evento visible en la línea de tiempo con su enlace en menos de 1 minuto (SC-002).
- Plazos aplicados en menos de 5 minutos (SC-005).
- Demo completa en menos de 5 minutos (SC-004).

**Constraints**:
- Cuerpo de las funciones de Vercel de unos 4.5 MB, así que los archivos se suben directo a
  Storage con URL firmada.
- Límite de archivo del plan de Supabase (50 MB en el gratis; se verifica).
- Cron de Vercel Hobby diario, así que se usa pg_cron.
- Pollar sin memo ni tesorería en Solana.
- Sin rampas para PEN.

**Scale/Scope**: una demo de hackathon con decenas de misiones y usuarios, 7 pantallas y unas 20
rutas.

No queda ningún NEEDS CLARIFICATION: todo se resolvió en [research.md](research.md). Los dos riesgos
abiertos (cómo se obtiene el access token de Pollar y la cobertura de KYC en Perú) tienen un spike
el día 1 y un respaldo definido.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Demo de punta a punta primero | Las historias se implementan en orden P1 a P6. Cada una deja el flujo completo. El set de demo y `advance-clock` permiten mostrarlo entero | ✅ |
| II. Trazabilidad del dinero | Una sola tabla `mission_events` hace de ledger, línea de tiempo y outbox, con memos v1 ([memo.md](contracts/memo.md)). Payout y refund van en una sola transacción con transferencia + memo. La vista `mission_balances` cuadra por construcción | ✅ |
| III. Cero cripto para el usuario | Login con Pollar (Google o email). El donante paga con `sendPayment` con fee patrocinado, o con fiat simulado. El piloto recibe en su wallet Pollar sin hacer nada. La jerga cripto solo aparece en los enlaces del explorer | ✅ |
| IV. Simplicidad | Un solo runtime (Next.js), sin Edge Functions. Sin Rust ni Anchor. KML escrito a mano. Deslizador con CSS. Sin ORM | ✅ |
| V. Seguridad | Los secretos solo viven en el env del servidor. RLS con SELECT públicos y ninguna escritura desde el cliente. La sesión Pollar se verifica en el servidor. Las donaciones se verifican en la cadena. El estado y los pagos los decide solo el servidor | ✅ (ver Complexity Tracking sobre la clave de la tesorería) |
| VI. Plazos como reglas del sistema | pg_cron llama cada minuto a `/api/cron/tick`, que aplica `transition()`. Es idempotente por la `idempotency_key` UNIQUE | ✅ |
| VII. Pruebas mínimas | Vitest sobre la máquina, el 50/50, los plazos, las claves, el KML y el memo | ✅ |
| VIII. Demo con respaldo | Seed de demo con el ortomosaico real, alertas guardadas, fiat simulado, `advance-clock` y video grabado | ✅ |

**Re-check después de la Fase 1**: data-model, contratos y quickstart siguen cumpliendo todos los
principios. La única concesión está justificada abajo.

## Project Structure

### Documentation (this feature)

```text
specs/001-pisquoc-mvp/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── api.md
│   └── memo.md
├── checklists/requirements.md
└── tasks.md             # lo genera /speckit-tasks
```

### Source Code (repository root)

```text
app/
├── (public)/page.tsx                 # Mapa de misiones + capa de alertas
├── missions/new/page.tsx             # Crear misión (prellenada desde una alerta)
├── missions/[id]/page.tsx            # Detalle: mapa, fondos, timeline, donar, deslizador
├── pilot/page.tsx                    # Panel del piloto (disponibles, mis misiones, entregas)
├── review/[deliveryId]/page.tsx      # Revisión del creador
├── profiles/[id]/page.tsx            # Perfil público del piloto
├── me/page.tsx                       # Feed del donante, KYC, licencia, retiros
├── admin/page.tsx                    # KYC/licencias simuladas, seed, avanzar reloj
└── api/                              # Route handlers de contracts/api.md
components/
├── ui/                               # shadcn/ui
├── map/                              # MissionMap, DrawArea, OrthoOverlay, CompareSlider (client-only)
└── missions/                         # FundingBar, Timeline, DonateDialog, DeliveryUploader
lib/
├── missions/machine.ts               # transition() pura
├── missions/payouts.ts               # Reparto 50/50
├── ledger/events.ts                  # Claves de idempotencia y creación de eventos
├── ledger/processor.ts               # Envía los pending: memo y transferencia (tick)
├── solana/treasury.ts                # Cliente kit + signer de la tesorería, transferChecked + memo
├── solana/verify-donation.ts         # getTransaction y validación
├── solana/memo.ts                    # Codifica y valida el memo v1
├── pollar/server.ts                  # verifyToken (/v3/tokens/verify)
├── pollar/client.tsx                 # Provider de @pollar/react
├── firecrawl/alerts.ts               # Fuentes + esquema de extracción
├── geo/area.ts, geo/kml.ts, geo/ubigeo-centroids.json
├── supabase/server.ts, supabase/browser.ts
└── clock.ts                          # now() con el desfase de demo
supabase/
├── migrations/                       # Tablas, enums, vistas, RLS, buckets, cron
└── seed/                             # Set de demo (misiones, usuarios, ortomosaico, alertas)
tests/
├── machine.test.ts
├── payouts.test.ts
├── memo.test.ts
└── kml.test.ts
```

**Structure Decision**: un solo proyecto Next.js en la raíz del repo. Frontend y backend (route
handlers) comparten `lib/`, sin separar paquetes. La lógica de negocio pura vive en
`lib/missions` y `lib/ledger`, y es lo que se testea. Supabase solo guarda los datos y hace de reloj
(pg_cron).

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| La clave de la tesorería es un secreto base58 en el env de Vercel, en lugar de Solana Keychain o KMS (lo que recomienda `solana-dev` para firmar desde un servidor) | Es devnet con fondos de prueba, y hay 3 días | Keychain con KMS agrega infraestructura y credenciales cloud que no aportan a la demo. **Ruta de mejora:** `keychainSigner()` antes de mainnet |
| Pasos simulados (fiat de Perú, retiro en soles y, si hace falta, KYC) | Pollar no soporta PEN ni memos en Solana (research R1) | No hay alternativa real en el plazo. Se etiquetan en la UI y en el memo (`fiat: simulado`) para no engañar a jueces ni donantes |
| Desvío del diseño: las alertas corren en un route handler y no en una Edge Function | Un solo runtime (constitución IV) | Una Edge Function agrega un segundo runtime (Deno) y otro deploy |
