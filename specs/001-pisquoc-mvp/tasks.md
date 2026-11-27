---

description: "Task list for PisquOC MVP (con programa onchain pisquoc_escrow)"
---

# Tasks: PisquOC MVP

**Input**: Design documents from `/specs/001-pisquoc-mvp/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/program.md, contracts/api.md, quickstart.md

**Tests**: según la constitución VII hay tests del programa (LiteSVM en WSL) y Vitest solo para
KML, intents y `nextAction`. No hay tests de UI.

**Organization**: Setup → Programa onchain → Foundational web → historias en el orden de prioridad del
spec → Polish.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (otro archivo, sin dependencias pendientes)
- **[Story]**: historia del spec (US1…US6)

---

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 Crear la app Next.js (TypeScript, App Router, Tailwind, ESLint, alias `@/*`, sin `src/`) en la raíz del repo. Generarla en una carpeta temporal y mover `package.json`, `app/`, `public/`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs` y `eslint.config.mjs` a la raíz, conservando el `.gitignore`
- [x] T002 Instalar las dependencias del plan.md en `package.json`: `@pollar/core` `@pollar/react` `@supabase/supabase-js` `@solana/kit` `@solana-program/token` `leaflet` `react-leaflet` `@geoman-io/leaflet-geoman-free` `@turf/area` `@mendable/firecrawl-js` `zod` `server-only`. Dev: `vitest` `tsx` `@types/leaflet` `codama` `@codama/nodes-from-anchor` `@codama/renderers-js`
- [x] T003 [P] Inicializar shadcn/ui (skill `shadcn`) con `button card dialog input textarea select badge progress tabs sonner label` en `components/ui/`
- [x] T004 [P] Configurar Vitest en `vitest.config.ts` (node, alias `@/`) y los scripts `"test": "vitest run"` y `"codegen": "tsx scripts/codegen.ts"` en `package.json`
- [x] T005 [P] `.env.example` con todas las variables de `specs/001-pisquoc-mvp/quickstart.md`, sin valores
- [x] T006 [P] `scripts/create-operator.ts`: genera la keypair del operador con `@solana/kit`, pide airdrop de devnet y crea su ATA de USDC (`USDC_MINT`). Imprime la dirección y la clave base58 **una sola vez** para `.env.local`. Abortar si el RPC no es devnet
- [ ] T007 **Manual (usuario)**:
  - Crear el proyecto en Supabase (activar `pg_cron` y `pg_net`).
  - Crear la app de Pollar en Test mode (claves, USDC con "sponsor transfers", SOL en la wallet GAS).
  - Conseguir la API key de Firecrawl.
  - (Ya hecho) WSL con Solana CLI 4.0 y Anchor 1.0.1. La wallet admin tiene SOL de devnet.
  - Cargar USDC de devnet en el operador con el faucet de Circle.
  - Completar `.env.local`.
- [ ] T008 Spike de Pollar (máximo 1 h) en `app/spike/page.tsx` y `app/api/spike/route.ts`:
  1. Obtener el access token tras `pollar.login()` y validarlo con `/v3/tokens/verify`.
  2. Leer la dirección SOLANA con `getWallets()`.
  3. Llamar a `getKycProviders('PE')`.
  4. Enviar 1 USDC con `sendPayment` al operador.

  Anotar el resultado en una sección "Resultado del spike" al final de `specs/001-pisquoc-mvp/research.md`, con el camino de auth y de KYC elegidos. Borrar los archivos del spike al terminar

---

## Phase 2: Programa onchain `pisquoc_escrow` (Blocking)

**Purpose**: el programa es la fuente de verdad de los estados y el dinero. Bloquea todo lo demás.
Las referencias `Mission.*`, `Donation.*` y `Config.*` son de `contracts/program.md`.

- [x] T009 Crear el workspace y escribir los tests primero.
  - Workspace: en WSL, desde `/mnt/d/hacksol`, ejecutar `anchor init anchor --no-git`. Renombrar el programa a `pisquoc_escrow`. En `anchor/programs/pisquoc_escrow/Cargo.toml`, activar `init-if-needed` y agregar `anchor-spl`. Poner `cluster = devnet` en `anchor/Anchor.toml`. Agregar `anchor/target`, `anchor/node_modules` y `anchor/.anchor` al `.gitignore`.
  - **Test primero:** `anchor/programs/pisquoc_escrow/tests/escrow.rs`, con LiteSVM, un mint de prueba propio y el `Clock` adelantado con `set_sysvar`. Debe cubrir:
  - reporte rápido completo (`create_mission` → `deposit` ×2 → `take` → `submit_delivery` → `approve`), con el pago al piloto y `Mission.paid`;
  - mapeo 50/50 con `goal` impar, y que el plazo del ortomosaico corra desde la aprobación de las crudas;
  - doble rechazo, en `InReview` e `InReviewOrtho`;
  - `crank_expire` para meta, vuelo y ortomosaico, ejecutado por una wallet que no es el operador;
  - `crank_auto_approve`;
  - `refund` proporcional en `Partial` y `FundingFailed`;
  - `deposit` que excede la meta (`ExceedsRemaining`), y `deposit` con un `donation_id` repetido;
  - `take` con `pilot = creator` (`PilotIsCreator`);
  - `approve` con una `pilot_token` ajena (`WrongPilot`) y `refund` hacia otra wallet (`WrongDonor`), que son V13 y SC-009;
  - `create_mission` con `demo = false` y duraciones distintas de las constantes (`InvalidDurations`)
- [x] T010 `anchor/programs/pisquoc_escrow/src/lib.rs`, primera parte: `declare_id!`, constantes, enums `Kind`/`Status`/`Part`/`Source`, cuentas `Config` (`Config.admin`, `Config.operator`, `Config.usdc_mint`), `Mission` (todos los campos de `contracts/program.md`, con `InitSpace`) y `Donation` (`Donation.donor`, `Donation.amount`, `Donation.source`, `Donation.settled`), errores `PisquocError`, eventos, e instrucciones `initialize` y `create_mission` (crea la bóveda con `token::authority = mission`, valida `Mission.goal > 0` y las duraciones según `Mission.demo`)
- [x] T011 `lib.rs`: `deposit` (operador; `0 < amount ≤ goal − funded`; `now < Mission.funding_deadline`; `source ≠ Reassigned`; `transfer_checked` del operador a la bóveda; init de `Donation`; si `Mission.funded == goal`, pasa a `Available`)
- [x] T012 `lib.rs`: `take`, `submit_delivery` y `reject`, con las reglas de `Mission.status`, `Mission.part`, `Mission.reject_count`, los plazos y los hashes (`Mission.raw_hash`, `Mission.final_hash`) de `contracts/program.md`. `submit_delivery` fija solo `Mission.review_deadline`
- [x] T013 `lib.rs`: `approve` y `crank_auto_approve`, con una función `pay_pilot()` compartida. La constraint `pilot.key() == mission.pilot` (`WrongPilot`). La `pilot_token` es una ATA `init_if_needed`. Montos según la parte (Single, Raw, Ortho). En Raw, además, fija `Mission.ortho_deadline = now + ortho_secs`. La transferencia se firma con las seeds de `Mission`. `Mission.paid` se actualiza con checked math
- [x] T014 `lib.rs`: `crank_expire`, permissionless, con las tres ramas y `NothingToExpire`
- [x] T015 `lib.rs`: `refund` (permissionless; `donor.key() == donation.donor` (`WrongDonor`); `share` en u128; `Donation.settled`; `Mission.refunded`) y `reassign` (operador; vault → target_vault; `Donation` nueva con `source = Reassigned`; el destino puede pasar a `Available`)
- [x] T016 En WSL, dentro de `anchor/`:
  1. `anchor build`, luego `anchor keys sync`, y `anchor build` otra vez.
  2. `anchor test`, con todo en verde.
  3. `anchor deploy --provider.cluster devnet` con la wallet admin.

  Anotar el Program ID en `anchor/README.md`. Respaldar `anchor/target/deploy/pisquoc_escrow-keypair.json` en `~/.config/solana/` de WSL (no va al repo). Copiar el IDL a `anchor/idl/pisquoc_escrow.json`. Si WSL falla, el respaldo es Solana Playground
- [x] T017 `scripts/codegen.ts`: Codama `rootNodeFromAnchor(anchor/idl/pisquoc_escrow.json)` → `renderJavaScriptVisitor('lib/solana/generated')`. Correr `npm run codegen` y commitear `lib/solana/generated/`
- [x] T018 `scripts/initialize-config.ts`: con el cliente generado y la wallet admin (ruta a `~/.config/solana/id.json`; se corre en WSL con `npx tsx`), ejecuta `initialize(operator = pubkey de T006)` en devnet solo si `Config` no existe. Anotar la firma y la PDA `Config` en `anchor/README.md`
- [x] T019 `scripts/smoke-devnet.ts` y `scripts/crank.ts`:
  - `smoke-devnet.ts`: con el operador, crea una misión demo, deposita 0.01 USDC y verifica la bóveda y la cuenta `Mission`.
  - `crank.ts <mission>`: ejecuta `crank_expire` o `crank_auto_approve` con cualquier wallet (V8).

**Checkpoint**: el programa está en devnet con todos los tests en verde, la config está inicializada
y el cliente TypeScript está generado.

---

## Phase 3: Foundational web (Blocking Prerequisites)

- [x] T020 Migración `supabase/migrations/0001_schema.sql` con los enums y tablas de `data-model.md`:
  - `profiles.pollar_user_id` (UNIQUE NOT NULL), `profiles.solana_address` (NOT NULL), `profiles.kyc_status`, `profiles.license_status`, `profiles.license_file_path` (NULL) y `profiles.is_admin`.
  - `missions.onchain_address` (UNIQUE NOT NULL), `missions.vault_address`, `missions.type`, `missions.area`, `missions.hectares`, `missions.altitude_m`, `missions.overlap_front_pct`, `missions.overlap_side_pct`, `missions.goal_usdc`, `missions.requires_license`, `missions.demo`, `missions.status`, `missions.current_part`, `missions.reject_count`, `missions.funded_usdc`, `missions.paid_usdc`, `missions.refunded_usdc`, los cuatro `missions.*_deadline` y `missions.synced_at`. CHECK de `missions.creator_id` ≠ `missions.pilot_id` y de los campos de vuelo obligatorios en mapeo.
  - `deliveries.part`, `deliveries.attempt` (1 o 2, contado desde la última toma; sin UNIQUE), `deliveries.review_status` y `deliveries.manifest_sha256`.
  - `delivery_files.kind`.
  - `mission_events.type`, `mission_events.instruction`, `mission_events.status`, `mission_events.idempotency_key` (UNIQUE NOT NULL), `mission_events.actor_id` (NULL), `mission_events.amount_usdc`, `mission_events.related_event_id`, `mission_events.tx_signature` y `mission_events.attempts`.
  - `alerts.source`, `alerts.timing`, `alerts.ubigeo`, `alerts.department`, `alerts.province`, `alerts.district` (NULL) y el UNIQUE source+url+hazard+ubigeo.
  - `follows` (PK compuesta).
- [x] T021 Migración `supabase/migrations/0002_views_rls_storage.sql`:
  - Vistas `mission_balances`, `pilot_stats` (con `pilot_stats.on_time_pct` por misión según `data-model.md`) y `public_profiles`.
  - RLS en todas las tablas. SELECT para anon en `missions`, `deliveries`, `delivery_files`, `mission_events` y `alerts`. `-- deny-all intencional` en `profiles` y `follows`.
  - `GRANT SELECT` en las vistas, en modo definer deliberado y comentado.
  - Buckets `deliveries` (público, solo lectura) y `licenses` (privado).
- [x] T022 [P] `lib/supabase/server.ts` (service role, `import 'server-only'`) y `lib/supabase/browser.ts` (anon)
- [x] T023 [P] `lib/api/http.ts`: errores `{ error: { code, message } }`, `parseBody(schema)` con zod, montos como string y el mapeo de `PisquocError` a HTTP (contracts/api.md)
- [x] T024 `lib/pollar/server.ts` (`verifyToken` con caché) y `lib/auth.ts`:
  - `requireUser`: upsert de `profiles.pollar_user_id`; `profiles.solana_address` sale del token verificado.
  - `requireAdmin`: según `ADMIN_POLLAR_IDS`.
  - Si T008 eligió el respaldo: Supabase Auth, con la dirección resuelta con `GET /v3/users` por email, o 403 `WALLET_NOT_LINKED`.
- [x] T025 [P] `lib/pollar/client.tsx` (provider de `@pollar/react`) y `components/auth/LoginButton.tsx`, montados en `app/layout.tsx`
- [x] T026 `lib/solana/client.ts` (server-only) y `lib/solana/pda.ts`:
  - Cliente `@solana/kit` con transacciones v1 y el signer de `OPERATOR_SECRET_KEY`.
  - Reintento con `SOLANA_RPC_FALLBACK_URL` si el principal da timeout o 429. Rechazar cualquier cluster que no sea devnet.
  - `simulateAndSend(ixs)`, que simula antes de enviar y confirma en `confirmed`.
  - PDAs de config, mission (UUID → 16 bytes), vault y donation.
- [x] T027 `lib/solana/instructions.ts`: un builder por cada instrucción de `contracts/program.md` sobre `lib/solana/generated/`. Las ATAs del piloto y del donante se derivan en el servidor desde `profiles.solana_address`, nunca desde el cliente
- [x] T028 `lib/solana/sync.ts`: `syncMissions(ids)` usa `getMultipleAccounts` y decodifica con el cliente generado. Actualiza el espejo (`missions.status`, `missions.funded_usdc`, `missions.paid_usdc`, `missions.refunded_usdc`, los plazos, `missions.pilot_id` por dirección, `missions.current_part`, `missions.reject_count` y `missions.synced_at`). Si detecta cambios que no hizo el operador (cranks de terceros), crea eventos `expiry` o `auto_approval` con su clave de idempotencia y busca la firma con `getSignaturesForAddress` de la PDA. Los `expiry` de vuelo guardan `payload.pilot_id`, leído del espejo **antes** de actualizarlo, y `payload.expired_from`
- [x] T029 [P] Test primero: `tests/processor.test.ts` para `nextAction(event, chainInfo)`:
  - un evento con firma se consulta en la cadena y no se reenvía;
  - un error `InvalidState` con la cuenta ya en el estado esperado se marca `confirmed`;
  - con 5 o más intentos, se deja de reintentar.
- [x] T030 `lib/ledger/events.ts`: claves de idempotencia de `data-model.md` (`mission_events.idempotency_key`) y `createEvent()` con `ON CONFLICT DO NOTHING RETURNING`
- [x] T031 `lib/ledger/processor.ts`: `processPending()` hace compare-and-set a `sending`, aplica `nextAction`, arma la instrucción (T027), ejecuta `simulateAndSend`, guarda `mission_events.tx_signature` y deja el evento en `confirmed` o en `failed` con `last_error`. Después llama a `syncMissions`
- [x] T032 `app/api/cron/tick/route.ts`: valida `x-cron-secret` y ejecuta, en orden, `syncMissions` (las activas), el encolado de `crank_expire` o `crank_auto_approve` para las vencidas (clave `expiry:` o `approval:`) y `processPending()`
- [x] T033 Migración `supabase/migrations/0003_cron.sql`: `cron.schedule` cada minuto a `/api/cron/tick` y cada hora a `/api/cron/alerts`, con `net.http_post`. La URL y el secreto vienen de `vault.decrypted_secrets`
- [x] T034 [P] Shell en `app/layout.tsx`, `components/layout/SiteHeader.tsx` y `components/layout/SiteFooter.tsx`: `lang="es-PE"` y navegación. En el footer, el Program ID y el operador con su enlace al explorer de devnet. Skill `impeccable`
- [x] T035 [P] `components/map/MissionMap.tsx` (client-only, `ssr:false`): Leaflet con base OSM y capa satelital Esri

**Checkpoint**: `npm test` en verde y `/api/cron/tick` responde 200 sincronizando una misión de prueba.

---

## Phase 4: User Story 1 - Crear una misión y financiarla con trazabilidad (Priority: P1)

**Goal**: crear una misión (onchain + offchain) y financiarla con depósitos verificables en la bóveda.

**Independent Test**: quickstart V1 y V2.

- [x] T036 [P] [US1] `lib/geo/area.ts`: `validatePolygon()` para `missions.area` y `hectares()` para `missions.hectares` (`data-model.md`)
- [x] T037 [P] [US1] `lib/money.ts`: unidades base ↔ texto, formato `es-PE` y `PEN_PER_USD = 3.75` "aprox." (comentario `ponytail:`)
- [x] T038 [P] [US1] `components/map/DrawArea.tsx` (geoman, devuelve un GeoJSON Polygon)
- [x] T039 [US1] `app/api/session/route.ts` (POST, `requireUser`)
- [x] T040 [US1] `app/api/missions/route.ts`:
  - Valida con zod `missions.type`, `missions.area`, `missions.goal_usdc` (tope `MAX_GOAL_USDC`), `missions.requires_license`, `missions.alert_id` y `missions.demo`. `demo` solo lo puede pedir un admin.
  - Inserta la fila con `onchain_address` y `vault_address`.
  - Encola `create_mission`: plazos constantes, o `DEMO_DURATIONS` si es demo. `creator` = `profiles.solana_address`.
  - Llama a `processPending()`.
- [x] T041 [US1] `app/missions/new/page.tsx`: formulario en español (título, descripción, tipo reporte rápido, `DrawArea`, meta en USD con su equivalente en PEN, "exigir licencia", y "misión demo" solo para admin). Muestra las hectáreas en vivo
- [x] T042 [US1] `lib/solana/verify-payment.ts`: `getTransaction(paymentSignature)` en `confirmed`. Mint = `USDC_MINT`. Con `postTokenBalances`, el owner de destino es el operador. La autoridad de origen es `profiles.solana_address` y el monto es el del intent. Los datos de la cadena se tratan como no confiables
- [x] T043 [P] [US1] Test primero: `tests/intent.test.ts` (firma y verificación HMAC, expiración y alteración del monto)
- [x] T044 [US1] `lib/donations/intent.ts` (HMAC con `APP_SIGNING_SECRET`, 15 min, según `data-model.md`) y `app/api/missions/[id]/donations/intent/route.ts` (recorta a `goal − funded` del espejo y devuelve `destination` = el operador)
- [x] T045 [US1] `app/api/missions/[id]/donations/route.ts`:
  - Método `pollar`: verifica el pago (T042), crea el evento `donation` con `mission_events.amount_usdc` y `payload.payment_signature` (clave `donation:<sig>`), y encola `deposit(donation_id = event.id, donor = solana_address, source = Pollar)`. Si el depósito falla por `ExceedsRemaining`, deposita lo que falta y devuelve el resto con un `excess_refund`. Si falla de forma permanente por otra razón (`DeadlinePassed`, `InvalidState`), devuelve el monto completo con un `excess_refund`. En los dos casos, `mission_events.related_event_id` = la donación, y es una transferencia del operador al donante (constitución II).
  - Método `fiat_simulado` (`DEMO_FIAT_SIMULATED`): `deposit(donor = operador, source = Simulated)`.
  - En los dos casos llama a `processPending()`.
- [x] T046 [P] [US1] `components/missions/FundingBar.tsx` (desde `mission_balances`, con PEN y número de donantes)
- [x] T047 [P] [US1] `components/missions/Timeline.tsx` y `lib/missions/labels.ts`: etiquetas en español de todos los `mission_events.type` y `missions.status`; "pago en proceso" si hay un `approval` en `pending` o `sending`; "ejecutado por terceros" si `actor_id` es NULL; enlace al explorer de devnet por `tx_signature`. Sin jerga cripto (FR-029)
- [x] T048 [US1] `components/missions/DonateDialog.tsx`: monto, máximo del intent, "Donar con mi cuenta" (`pollar.sendPayment({ chain:'SOLANA', destination, amount, mint })` y luego POST con la firma), y los botones "Yape/Plin (simulado)" y "Tarjeta (simulado)" con la etiqueta "simulación" (constitución III). Errores claros
- [x] T049 [US1] `app/missions/[id]/page.tsx`:
  - Mapa con el área, `FundingBar`, donantes, los cuatro montos del saldo (FR-017), `Timeline` y `DonateDialog`.
  - Enlace a la PDA `Mission` y a la bóveda en el explorer.
  - Insignia "demo" si `missions.demo` (FR-039).
  - Crea `components/missions/Countdown.tsx` y muestra el plazo activo, visible también para el creador (FR-026).
  - Refresco cada 5 s mientras haya eventos `pending`.
- [x] T050 [US1] `app/page.tsx`: mapa público de misiones con filtros por estado y tipo

**Checkpoint**: V1 y V2 pasan, y la bóveda y la cuenta `Mission` muestran los fondos en el explorer.

---

## Phase 5: User Story 2 - El piloto vuela, entrega y cobra (Priority: P2)

**Goal**: tomar, entregar, aprobar o rechazar, y cobrar desde la bóveda. Con esto queda el **MVP**
(constitución I).

**Independent Test**: quickstart V3, V4 y V5.

- [x] T051 [P] [US2] `app/api/profile/kyc/start/route.ts` y la sección KYC en `app/me/page.tsx` (Pollar `<KycModal>` o `profiles.kyc_status = pending` simulado, según T008)
- [x] T052 [P] [US2] `app/api/admin/profiles/[id]/kyc/route.ts` y `app/admin/page.tsx` (aprobar en simulado o rechazar `profiles.kyc_status`; `requireAdmin`)
- [x] T053 [US2] `app/api/missions/[id]/take/route.ts`: valida `profiles.kyc_status`, `missions.requires_license` contra `profiles.license_status`, y que no sea el creador. Encola `take(pilot = profiles.solana_address)` con la clave `take:`. Si el programa responde `InvalidState`, o si `createEvent` devuelve un evento existente con otro `actor_id`: 409 `MISSION_TAKEN`
- [x] T054 [US2] `app/api/missions/[id]/deliveries/upload-urls/route.ts`: solo el piloto asignado y dentro del plazo del espejo. Valida `delivery_files.kind`, `delivery_files.mime` y `delivery_files.size_bytes`, con un tope de 200 MB por entrega (`data-model.md`). Devuelve la URL firmada
- [x] T055 [US2] `app/api/missions/[id]/deliveries/route.ts`:
  - Calcula por streaming `delivery_files.sha256` y `deliveries.manifest_sha256`.
  - Exige `deliveries.note` en `single` y asigna `deliveries.attempt`.
  - Encola `submit_delivery(hash = manifest)` con la clave `delivery:`.
  - `export const maxDuration` al máximo del plan Hobby (verificarlo).
- [x] T056 [US2] `components/missions/DeliveryUploader.tsx`: valida antes de subir, sube directo con la URL firmada, muestra progreso, permite reintentar y luego hace POST
- [x] T057 [P] [US2] Extender `components/missions/Countdown.tsx` (de T049) con el estado "vencido" y un aviso cuando falte 1 h
- [x] T058 [US2] `app/pilot/page.tsx`: misiones disponibles (hectáreas, monto, "Tomar") y mis misiones (estado, `Countdown` y `DeliveryUploader`)
- [x] T059 [US2] `app/api/deliveries/[id]/review/route.ts`: solo el creador.
  - Al aprobar encola `approve` (clave `approval:<delivery>`, con `mission_events.amount_usdc` calculado según la parte y `mission_events.related_event_id` = el evento `delivery`).
  - Al rechazar exige `deliveries.reject_reason` y encola `reject` (clave `rejection:<delivery>`).
  - Actualiza `deliveries.review_status` y llama a `processPending()`.
- [x] T060 [US2] `app/review/[deliveryId]/page.tsx`: archivos con su huella, nota, `Countdown` de revisión, y aprobar o rechazar con motivo obligatorio
- [x] T061 [US2] `app/api/withdrawals/route.ts` y "Retirar a Yape/BCP (simulado)" en `app/me/page.tsx` (`withdrawal_simulated` offchain; muestra el saldo USDC real de la wallet)

**Checkpoint (MVP)**: V1–V5 pasan. El pago al piloto sale de la bóveda en la misma instrucción
`approve`.

---

## Phase 6: User Story 3 - Mapeo con pago en dos partes y ortomosaico (Priority: P3)

**Independent Test**: quickstart V6.

- [x] T062 [P] [US3] Test primero: `tests/kml.test.ts` (Polygon cerrado, coordenadas `lng,lat,0`)
- [x] T063 [US3] `lib/geo/kml.ts` (plantilla a mano) y `app/api/missions/[id]/kml/route.ts`, solo para `missions.type = mapping`
- [x] T064 [US3] Tipo "mapeo" en `app/missions/new/page.tsx` y `app/api/missions/route.ts`, con `missions.altitude_m`, `missions.overlap_front_pct` y `missions.overlap_side_pct` (rangos de `data-model.md`). Botón "Descargar KML" en el detalle
- [x] T065 [US3] Partes raw y ortho en `app/api/missions/[id]/deliveries/route.ts` y `components/missions/DeliveryUploader.tsx`. En ortho se exigen `deliveries.ortho_bounds` (por defecto el bbox del polígono) y `deliveries.ortho_captured_on`, con `delivery_files.kind = ortho_image`
- [x] T066 [P] [US3] `components/map/OrthoOverlay.tsx` (`L.imageOverlay`)
- [x] T067 [P] [US3] `components/map/CompareSlider.tsx` (Esri Wayback con fecha conocida, verificada al implementar, contra el ortomosaico; `range` + `clip-path`; fechas visibles)
- [x] T068 [US3] Integrar `OrthoOverlay` y `CompareSlider` en `app/missions/[id]/page.tsx`, y el plazo de 48 h en `app/pilot/page.tsx`

**Checkpoint**: V6 pasa con el ortomosaico real del fundador.

---

## Phase 7: User Story 4 - Plazos que se cumplen solos (Priority: P4)

**Goal**: los plazos ya los impone el programa (T012–T014) y los ejecuta el tick (T032). Falta el
"settle" de los donantes y dejarlo demostrable.

**Independent Test**: quickstart V7 y V8.

- [x] T069 [US4] `app/api/donations/[eventId]/settle/route.ts`: solo el donante, y solo en `funding_failed` o `partial`.
  - `refund` encola la instrucción `refund`.
  - `reassign` encola `reassign`, con destino en `funding` a ≤ 50 km y donde el share cabe en lo que le falta. Crea un evento `donation` en el destino.
  - Clave `settle:<eventId>`. `mission_events.amount_usdc` = el share calculado como en `contracts/program.md`, y `mission_events.related_event_id` = la donación.
- [x] T070 [US4] Sección "Mis donaciones" en `app/me/page.tsx`, con "Reembolsar" y "Pasar a otra misión" (solo ofrece destinos donde cabe el share) para las misiones en `funding_failed` o `partial`
- [x] T071 [US4] Botón "Ejecutar vencimiento" en `app/missions/[id]/page.tsx`, visible cuando hay un plazo vencido. Arma la instrucción `crank_expire` o `crank_auto_approve` para que **cualquiera** la firme con su wallet externa (FR-038). Si no hay wallet externa, muestra el comando `npx tsx scripts/crank.ts <mission>` y explica que el tick lo ejecuta solo

**Checkpoint**: V7 y V8 pasan, también con un crank ejecutado con `scripts/crank.ts` por una wallet que
no es el operador.

---

## Phase 8: User Story 5 - Alertas oficiales que sugieren misiones (Priority: P5)

**Independent Test**: quickstart V9.

- [x] T072 [P] [US5] `lib/geo/ubigeo-centroids.json` (dataset público de ubigeos, con la fuente anotada en `lib/geo/ubigeo.ts`) y `lib/geo/ubigeo.ts` (búsqueda normalizada)
- [x] T073 [US5] `lib/firecrawl/alerts.ts`: 2 o 3 fuentes vigentes (verificar las URLs de SENAMHI, COEN/INDECI y CENEPRED) y el esquema JSON de extracción
- [x] T074 [US5] `app/api/cron/alerts/route.ts`: hace upsert de `alerts.source`, `alerts.timing`, `alerts.ubigeo`, `alerts.department`, `alerts.province`, `alerts.district`, `alerts.lat` y `alerts.lng` (con `lib/geo/ubigeo.ts`, o NULL), con el UNIQUE de `data-model.md`. Si una fuente falla, conserva las alertas anteriores
- [x] T075 [US5] Capa de alertas en `app/page.tsx` (fuente, peligro, fecha del aviso y `alerts.fetched_at`; lista aparte para las que no tienen ubicación) y "Crear misión aquí" → `/missions/new?alertId=`, que prellena unas 50 ha y el tipo según `alerts.timing`, sin publicar hasta confirmar
- [x] T076 [US5] `supabase/seed/alerts.json`, un snapshot real de alertas para el respaldo

**Checkpoint**: V9 pasa, también sin Firecrawl.

---

## Phase 9: User Story 6 - Seguir misiones y reputación del piloto (Priority: P6)

**Independent Test**: quickstart V10.

- [x] T077 [P] [US6] `app/api/missions/[id]/follow/route.ts` (sobre `follows`) y el botón "Seguir" en `app/missions/[id]/page.tsx`
- [x] T078 [US6] `app/api/me/feed/route.ts` y "Mi feed" en `app/me/page.tsx`
- [x] T079 [P] [US6] `app/profiles/[id]/page.tsx` (con `public_profiles` y `pilot_stats`)
- [x] T080 [US6] Licencias:
  - `app/api/profile/license/upload-url/route.ts` y `app/api/profile/license/route.ts`: guardan `profiles.license_file_path` y ponen `profiles.license_status = pending`.
  - La subida en `app/me/page.tsx`.
  - `app/api/admin/profiles/[id]/license/route.ts` y su sección en `app/admin/page.tsx`.

**Checkpoint**: V10 pasa.

---

## Phase 10: Polish & Cross-Cutting Concerns

- [ ] T081 Set de demo en `supabase/seed/demo.ts` y `app/api/admin/demo/seed/route.ts` (solo con `DEMO_MODE`).
  - Contenido: usuarios de demo, misiones demo en varios estados, el ortomosaico del fundador en `supabase/seed/ortho/` y `alerts.json`.
  - Además, **misiones ya pagadas de los dos tipos, ejecutadas de verdad en devnet** (con sus firmas reales), para mostrarlas aunque el RPC falle (constitución VIII).
  - **Prioridad alta:** hacerlo apenas funcione US3.
- [ ] T082 [P] Pasada de UI con `impeccable` y `web-design-guidelines` sobre `app/` y `components/`: copy en español, sin jerga cripto, estados vacíos y de error, accesibilidad y responsive
- [x] T083 [P] Revisión de seguridad, con el resultado en `specs/001-pisquoc-mvp/checklists/security.md`:
  - **Programa:** guía de seguridad de `solana-dev` (signers, `has_one`, seeds, mint, checked math, `init_if_needed`).
  - **Web:** `server-only`, RLS (que la anon key no pueda escribir), `x-cron-secret`, `requireAdmin`, y que las direcciones y montos los decida siempre el servidor.
- [ ] T084 Deploy de la web con la skill `deploy-to-vercel`: variables de entorno, URL de producción en el secreto del cron (T033) y verificación del tick
- [ ] T085 Recorrer V1–V13 de `specs/001-pisquoc-mvp/quickstart.md` en la URL pública y corregir lo que falle
- [ ] T086 `README.md`: pitch (*pisqu* = pájaro + OC), Program ID y enlaces, arquitectura, qué garantiza el programa y qué no (la confianza en el operador), qué es simulado, y el guion de la demo. **Manual (usuario)**: grabar el video de respaldo

---

## Dependencies & Execution Order

- **Setup** → **Programa (Phase 2)** → **Foundational web (Phase 3)** → historias.
- T007 (manual) va antes de T008 y T018. T006 va antes de T018. T008 decide cómo se hacen T024 y T051.
- **US1** depende de las fases 2 y 3. **US2** depende de US1 (necesita una misión financiada) → **MVP**.
- **US3** depende de US2. **US4** depende de US1 y US2. **US5** depende de T041. **US6** depende de US1 y US2.
- **Polish**: T081 apenas termine US3; el resto al final.

### Within Each Phase

- Los tests (T009, T029, T043, T062) se escriben primero.
- Programa: T009 → T010 → … → T015 (el mismo archivo `lib.rs`, en secuencia) → T016 → T017 → T018 → T019.
- Web: lib → API → componentes → páginas.

### Parallel Opportunities

- Setup: T003, T004, T005 y T006.
- Mientras se escribe el programa (Phase 2): T020–T025 y T034–T035 no dependen del IDL.
- US1: T036, T037, T038, T043, T046 y T047.
- US3: T062, T066 y T067.

## Parallel Example: Phase 2 + Phase 3

```bash
Task: "anchor/programs/pisquoc_escrow/src/lib.rs (T010–T015)"
Task: "supabase/migrations/0001_schema.sql (T020)"
Task: "lib/supabase/server.ts + browser.ts (T022)"
Task: "components/map/MissionMap.tsx (T035)"
```

## Implementation Strategy

### MVP First (US1 + US2, constitución I)

1. Setup con el spike (T008).
2. Programa en devnet con los tests en verde (T009–T019).
3. Foundational web.
4. US1 + US2. **STOP and VALIDATE** con V1–V5. Deploy temprano.

### Calendario

- **Día 1 (27 nov):** Setup + programa desplegado (T009–T019) + Foundational web. Si el programa se alarga, T034–T035 pasan al día 2.
- **Día 2 (28 nov):** US1 + US2 por la mañana, con el **MVP desplegado (V1–V5)**. US3 + T081 por la tarde.
- **Día 3 (29 nov):** US4, US5, US6, Polish, V1–V13 y el video.
- **Si falta tiempo, se recorta en este orden:** US6, US5, la instrucción `reassign` (queda solo `refund`). Nunca se recortan el programa, US1–US3, el seed ni el video.

## Notes

- **Gate de cada tarea** (constitución, Flujo de Desarrollo): no está terminada hasta que pasen los tests del programa y `npm test` y, desde el MVP, el flujo de punta a punta siga funcionando.
- El programa se compila en WSL (`/mnt/d/hacksol/anchor`). Cada vez que cambia la interfaz: copiar el IDL a `anchor/idl/` y correr `npm run codegen`.
- Los commits los decide el builder.
