# Implementation Plan: PisquOC MVP

**Branch**: `001-pisquoc-mvp` | **Date**: 2026-11-27 (actualizado con el programa onchain) | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-pisquoc-mvp/spec.md`

## Summary

PisquOC es una web app donde se crean misiones de dron para GRD en Perú, los donantes las financian
y los pilotos las vuelan y cobran. Los fondos de cada misión están en la bóveda de un programa
Anchor propio (`pisquoc_escrow`, Solana devnet). El programa impone los estados, los plazos (con
`Clock`) y los pagos: el dinero solo puede ir al piloto asignado o volver a los donantes. Los
vencimientos son permissionless.

Como las wallets gestionadas de Pollar no firman instrucciones propias, el servidor firma como
operador después de verificar la sesión Pollar. Supabase es el espejo de la cadena para la UI, y
guarda los datos offchain (área, archivos, alertas). Firecrawl trae las alertas oficiales.

## Technical Context

**Language/Version**: TypeScript 5 sobre Node.js 20.18+ (web). Rust 1.96 + Anchor 1.0.1 en WSL
Ubuntu, con Solana CLI 4.0.0 (programa).

**Primary Dependencies**:
- Web: Next.js (App Router), React, Tailwind, shadcn/ui.
- Pollar: `@pollar/core` y `@pollar/react` (0.12.x).
- Datos: `@supabase/supabase-js`.
- Solana: `@solana/kit` 8 y `@solana-program/token`. El cliente del programa se genera con Codama
  (`codama`, `@codama/nodes-from-anchor`, `@codama/renderers-js`).
- Mapas: `react-leaflet`, `leaflet`, `@geoman-io/leaflet-geoman-free`, `@turf/area`.
- Otras: `@mendable/firecrawl-js`, `zod`.
- Programa: `anchor-lang` 1.0.1 (feature `init-if-needed`) y `anchor-spl` (token,
  associated_token). Tests con `litesvm`.
- Dev web: `tsx` (para los scripts).

**Storage**: cuentas onchain (contracts/program.md), Supabase Postgres (espejo y datos offchain,
data-model.md) y Supabase Storage (`deliveries` público de solo lectura, `licenses` privado).

**Testing**: tests del programa en Rust con LiteSVM (`anchor test` en WSL, adelantando el `Clock`
para los plazos reales). Vitest para la lógica off-chain que queda (KML, intents, `nextAction`).

**Target Platform**: navegador moderno de escritorio y móvil. Serverless en Vercel. Solana devnet.

**Project Type**: web app (un solo proyecto Next.js) + un programa Solana.

**Performance Goals**:
- Un evento visible en la línea de tiempo en menos de 1 minuto (SC-002).
- Plazos ejecutados en menos de 5 minutos (SC-005).
- Demo completa en menos de 5 minutos (SC-004), usando misiones demo con plazos cortos.

**Constraints**:
- Pollar no firma instrucciones propias, así que firma el operador.
- No hay rampas para PEN.
- El `Clock` de devnet no se puede adelantar, así que se usan plazos de demo.
- Vercel limita el cuerpo de las funciones a unos 4.5 MB, así que los archivos se suben directo a
  Storage con URL firmada.
- Límite de archivo del plan de Supabase.
- El programa se compila en WSL. Los builds sobre `/mnt/d` (disco de Windows) son más lentos; si
  molesta, se usa un `target` en el disco de Linux.

**Scale/Scope**: una demo de hackathon con decenas de misiones, 7 pantallas, unas 20 rutas y 11
instrucciones onchain.

No queda ningún NEEDS CLARIFICATION (research R0–R8). Riesgos con spike el día 1: el access token de
Pollar y KYC en Perú.

## Constitution Check (v2.1.0)

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Demo de punta a punta primero | El orden es Programa → US1 → US2 (MVP = flujo completo) → US3… El seed crea misiones ya pagadas en la cadena | ✅ |
| II. Trazabilidad | Hay bóveda PDA por misión. Cada acción es una instrucción con su evento y su firma. El espejo `missions` y la línea de tiempo `mission_events` se alimentan de la cadena. El invariante lo garantiza el programa | ✅ |
| III. Cero cripto | Login con Pollar. El donante usa `sendPayment` o fiat simulado (`Donation.source = Simulated`). El operador firma y paga los fees de las instrucciones. El piloto cobra en su wallet Pollar | ✅ |
| IV. Simplicidad | Un programa mínimo (11 instrucciones, sin campos especulativos). La máquina de estados solo existe onchain. Un runtime web. KML a mano. Deslizador con CSS | ✅ |
| V. Seguridad | Secretos (clave del operador, API keys) solo en el server. RLS y deny-all documentado. Sesión verificada antes de firmar. El programa valida seeds, `has_one`, mint y piloto/donante, y rechaza transiciones inválidas | ✅ |
| VI. Plazos | `Clock` en el programa. Los cranks son permissionless y pg_cron los ejecuta cada minuto. En misiones que no son demo, el programa exige los plazos exactos | ✅ |
| VII. Pruebas | Tests del programa: flujo, 50/50, doble rechazo, vencimientos, reembolso proporcional y pago a una cuenta ajena. Vitest para KML, intents y `nextAction` | ✅ |
| VIII. Respaldo | Seed con misiones pagadas onchain, alertas guardadas, RPC alternativo, fiat simulado y video | ✅ |

**Re-check después de la Fase 1**: program.md, data-model, api y quickstart cumplen todos los
principios. Las concesiones están en Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/001-pisquoc-mvp/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── program.md       # Programa onchain: interfaz pública
│   └── api.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
anchor/                               # Workspace Anchor 1.0.1 (se compila en WSL)
├── Anchor.toml                       # cluster = devnet, wallet = ~/.config/solana/id.json
├── Cargo.toml
├── programs/pisquoc_escrow/
│   ├── Cargo.toml                    # anchor-lang (init-if-needed), anchor-spl
│   ├── src/lib.rs                    # Programa
│   └── tests/escrow.rs               # Tests LiteSVM
├── idl/pisquoc_escrow.json           # IDL copiado de target/idl (va al repo)
└── README.md                         # Program ID, comandos de build, test y deploy
app/
├── page.tsx                          # Mapa de misiones + capa de alertas
├── missions/new/page.tsx
├── missions/[id]/page.tsx
├── pilot/page.tsx
├── review/[deliveryId]/page.tsx
├── profiles/[id]/page.tsx
├── me/page.tsx
├── admin/page.tsx
└── api/                              # Route handlers (contracts/api.md)
components/
├── ui/                               # shadcn/ui
├── map/                              # MissionMap, DrawArea, OrthoOverlay, CompareSlider
└── missions/                         # FundingBar, Timeline, DonateDialog, DeliveryUploader, Countdown
lib/
├── solana/generated/                 # Cliente Codama generado desde anchor/idl/pisquoc_escrow.json (no se edita a mano)
├── solana/client.ts                  # Cliente kit (RPC + fallback) y signer del operador
├── solana/pda.ts                     # Derivación de PDAs (mission, vault, donation, config)
├── solana/instructions.ts            # Builders por instrucción (usan generated/)
├── solana/sync.ts                    # Lee las cuentas Mission y actualiza el espejo
├── solana/verify-payment.ts          # Verifica sendPayment
├── ledger/events.ts                  # Claves de idempotencia y creación de eventos
├── ledger/processor.ts               # Outbox: envía las instrucciones y usa nextAction
├── pollar/server.ts, pollar/client.tsx
├── firecrawl/alerts.ts
├── geo/area.ts, geo/kml.ts, geo/ubigeo.ts, geo/ubigeo-centroids.json
├── donations/intent.ts
├── money.ts
└── supabase/server.ts, supabase/browser.ts
scripts/
├── create-operator.ts                # Genera la keypair del operador en devnet + ATA USDC
├── codegen.ts                        # Codama: anchor/idl/pisquoc_escrow.json → lib/solana/generated
├── initialize-config.ts              # initialize(operator) con la wallet admin
├── smoke-devnet.ts                   # Smoke del programa en devnet
└── crank.ts                          # Ejecuta crank_* con cualquier wallet (FR-038)
supabase/
├── migrations/
└── seed/
tests/                                # Vitest: kml, intent, processor
```

**Structure Decision**: un proyecto Next.js en la raíz y el workspace Anchor en `anchor/`, separado
para que el `package.json` y el `Cargo.toml` no se mezclen. El programa se compila, testea y despliega
desde WSL (`/mnt/d/hacksol/anchor`). Después de cada cambio de interfaz, el IDL se copia a
`anchor/idl/` y se corre `npm run codegen`.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| El operador firma en nombre de los usuarios, lo que deja confianza en la aprobación del creador y en la asignación del piloto | Pollar no firma instrucciones propias en Solana (R1) | Usar wallets externas rompe el principio III. El programa sigue limitando a dónde puede ir el dinero |
| La clave del operador es un secreto base58 en el env de Vercel, en lugar de Keychain o KMS | Devnet, fondos de prueba, 3 días | Keychain o KMS agrega infraestructura cloud. **Mejora:** `keychainSigner()` antes de mainnet |
| Pasos simulados (fiat de Perú, retiro en soles y, si hace falta, KYC) | Pollar no soporta PEN | Se etiquetan en la UI y onchain (`Donation.source`) |
| El reembolso de excedentes y de depósitos rechazados va fuera del programa (`excess_refund`) | Esos fondos nunca entran a la bóveda | Meterlos a la bóveda para sacarlos de nuevo solo agrega instrucciones. La constitución II lo permite con un evento registrado |
