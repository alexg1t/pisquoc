# Data Model: PisquOC MVP

Hay dos capas:
1. **Onchain** (fuente de verdad del dinero, los estados y los plazos): las cuentas del programa
   `pisquoc_escrow`. Ver [contracts/program.md](contracts/program.md).
2. **Supabase** (espejo para la UI y datos offchain): Postgres + Storage.

Montos en **unidades base de USDC** (`bigint`, 6 decimales). Fechas en `timestamptz` (UTC). RLS
activo en todas las tablas: SELECT públicos donde se indica; las vistas con `GRANT SELECT`; deny-all
documentado en el resto; ninguna escritura desde el cliente (research R3).

## profiles

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| pollar_user_id | text UNIQUE NOT NULL | `userId` de `/v3/tokens/verify` |
| display_name | text | |
| solana_address | text NOT NULL | Wallet Solana gestionada por Pollar: es el `pilot` y el `donor` onchain |
| kyc_status | enum `none\|pending\|approved\|rejected\|simulated_approved` | Para tomar misiones se exige `approved` o `simulated_approved` (FR-003) |
| license_status | enum `none\|pending\|verified\|rejected` | Sello de licencia (FR-004) |
| license_file_path | text NULL | Bucket privado `licenses` |
| is_admin | bool default false | Se calcula a partir de `ADMIN_POLLAR_IDS` al hacer upsert |
| created_at | timestamptz | |

Sin SELECT público. Se expone solo mediante la vista `public_profiles`.

## missions (espejo de `Mission` onchain + datos offchain)

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | Sus 16 bytes son el `mission_id` de la PDA |
| onchain_address | text UNIQUE NOT NULL | PDA `["mission", id]` |
| vault_address | text NOT NULL | PDA `["vault", mission]` |
| creator_id | uuid FK profiles | Onchain: `creator` = `profiles.solana_address` |
| type | enum `quick_report\|mapping` | = `Mission.kind` |
| title, description | text | Solo offchain |
| area | jsonb (GeoJSON Polygon) | Solo offchain. Validación: anillo cerrado, entre 4 y 200 vértices, dentro del bbox de Perú |
| hectares | numeric(10,2) | La calcula el servidor con `@turf/area` (FR-007) |
| altitude_m | int NULL | Solo en mapeo. Rango 20–120 |
| overlap_front_pct, overlap_side_pct | int NULL | Solo en mapeo. Rango 50–90 |
| goal_usdc | bigint | Mayor que 0 y menor o igual a `MAX_GOAL_USDC`. = `Mission.goal` |
| requires_license | bool | Solo offchain: lo valida el servidor antes de `take` (FR-010) |
| demo | bool | = `Mission.demo`. Solo un admin puede crear misiones demo (FR-039) |
| alert_id | uuid FK alerts NULL | |
| status | enum `funding\|available\|in_flight\|in_review\|processing_ortho\|in_review_ortho\|paid\|partial\|funding_failed` | **Espejo** de `Mission.status` |
| pilot_id | uuid FK profiles NULL | Espejo de `Mission.pilot` (se resuelve por `solana_address`) |
| current_part | enum `single\|raw\|ortho` NULL | Espejo de `Mission.part` |
| reject_count | int | Espejo |
| funded_usdc, paid_usdc, refunded_usdc | bigint | Espejo de `Mission.funded/paid/refunded` |
| funding_deadline, flight_deadline, ortho_deadline, review_deadline | timestamptz NULL | Espejo de los plazos onchain |
| synced_at | timestamptz | Última lectura de la cadena |
| created_at, updated_at | timestamptz | |

SELECT público. CHECK: `creator_id <> pilot_id`. CHECK: si `type = 'mapping'`, los campos de vuelo
no son NULL. **Quien escribe** `status`, los montos, los plazos, `pilot_id`, `current_part` y
`reject_count` es solo la sincronización desde la cadena (`lib/solana/sync.ts`).

### Estados (los impone el programa)

La tabla completa de transiciones, con sus condiciones y efectos, está en
[contracts/program.md](contracts/program.md), sección Instrucciones. En resumen:

`funding → available → in_flight → in_review → paid` (reporte rápido)
`… in_review → processing_ortho → in_review_ortho → paid` (mapeo, con pago 50 % + 50 %)

Ramas: el rechazo (1 reenvío), el vencimiento del vuelo (vuelve a `available`), el vencimiento del
ortomosaico o el doble rechazo del ortomosaico (`partial`), y la meta no alcanzada
(`funding_failed`).

La UI muestra "pago en proceso" mientras hay un evento `approval` en `pending` o `sending`. La
misión espejo solo pasa a `paid` cuando la transacción se confirma, y el pago es atómico con el
cambio de estado.

## deliveries

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| mission_id | uuid FK | |
| pilot_id | uuid FK | |
| part | enum `single\|raw\|ortho` | |
| attempt | int (1 o 2) | Se cuenta desde la última toma del piloto. Sin UNIQUE: si otro piloto toma la misión, vuelve a empezar en 1. El máximo de un reenvío lo impone el programa (`Mission.reject_count`) |
| note | text | Obligatoria en `single` |
| manifest_sha256 | text | SHA-256 de la lista ordenada de los sha256 de los archivos. Es el `hash` de `submit_delivery` |
| ortho_bounds | jsonb NULL | `{north,south,east,west}` en grados. Obligatorio si `part = ortho` |
| ortho_captured_on | date NULL | Fecha del vuelo, para el deslizador |
| review_status | enum `pending\|approved\|auto_approved\|rejected` | |
| reject_reason | text NULL | Obligatorio si `rejected` (FR-022) |
| submitted_at, reviewed_at | timestamptz | |

SELECT público.

## delivery_files

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| delivery_id | uuid FK | |
| kind | enum `photo\|video\|raw_image\|ortho_image\|report` | `ortho_image`: PNG, JPG o WebP |
| storage_path | text | Bucket `deliveries` |
| mime, size_bytes | text, bigint | Lista de permitidos y límite del plan. Máximo 200 MB por entrega (FR-021) |
| sha256 | text | Lo calcula el **servidor** por streaming (R7) |

SELECT público.

## mission_events (línea de tiempo + outbox de instrucciones)

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | En `donation`, sus 16 bytes son el `donation_id` de la PDA |
| mission_id | uuid FK | |
| type | enum `donation\|take\|delivery\|approval\|auto_approval\|rejection\|expiry\|refund\|reassignment\|excess_refund\|withdrawal_simulated` | |
| instruction | text NULL | Instrucción del programa que se envía (`deposit`, `take`, `submit_delivery`, `approve`, `crank_auto_approve`, `reject`, `crank_expire`, `refund`, `reassign`). NULL en los eventos offchain |
| actor_id | uuid FK profiles NULL | NULL = sistema o cranker |
| amount_usdc | bigint NULL | En donation, approval, auto_approval, refund, reassignment y excess_refund |
| related_event_id | uuid FK mission_events NULL | refund o reassignment → donation; approval → delivery |
| payload | jsonb | Por ejemplo `{source:'pollar'\|'simulated', payment_signature, part, delivery_id, target_mission_id, expired_from}` |
| idempotency_key | text UNIQUE NOT NULL | Ver claves abajo |
| status | enum `pending\|sending\|confirmed\|failed\|offchain` | |
| tx_signature | text NULL | Firma de la instrucción del programa (o de la transferencia en `excess_refund`). Se guarda antes de transmitir |
| attempts | int default 0 | Máximo 5 |
| last_error | text NULL | |
| sending_at | timestamptz NULL | Inicio del último intento. Un `sending` (o una firma sin confirmar) con más de 5 min se reintenta |
| created_at, confirmed_at | timestamptz | |

SELECT público (es la línea de tiempo, FR-028). Los eventos `expiry` y `auto_approval` ejecutados
por terceros se registran cuando la sincronización detecta el cambio: `actor_id` NULL y la firma
obtenida con `getSignaturesForAddress` de la PDA de la misión. Todo evento `expiry` de vuelo guarda
`payload.pilot_id` (el piloto que tenía la misión, leído del espejo **antes** de actualizarlo) y
`payload.expired_from`.

**Claves de idempotencia** (FR-018). Además, las PDAs y los estados del programa ya impiden los
duplicados:
- `donation:<payment_signature>` (real) / `donation:sim:<intent>` (simulada)
- `take:<mission_id>:<n>` (`n` = número de toma)
- `delivery:<delivery_id>`
- `approval:<delivery_id>` (sirve también para `auto_approval`)
- `rejection:<delivery_id>`
- `expiry:<mission_id>:<status_from>:<deadline>`
- `settle:<donation_event_id>` (sirve para `refund` y para `reassignment`)
- `excess:<payment_signature>`

**Saldo por misión** (vista `mission_balances`, FR-017): se lee del espejo:
- `donated = funded_usdc`
- `paid = paid_usdc`
- `refunded = refunded_usdc`
- `retained = funded − paid − refunded`, que es el saldo de la bóveda.

## alerts

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| source | enum `senamhi\|indeci\|cenepred` | |
| hazard | text | |
| timing | enum `forecast\|occurred` | Sugiere el tipo de misión |
| department, province, district | text NULL | |
| ubigeo | text NULL | Se resuelve con la tabla de centroides |
| lat, lng | double NULL | NULL = no se ubicó (solo aparece en la lista) |
| issued_at, fetched_at | timestamptz | |
| url | text | |
| raw | jsonb | |

UNIQUE (source, url, hazard, ubigeo). SELECT público.

## follows

`(profile_id uuid, mission_id uuid)` PK compuesta. Deny-all (se accede solo vía API).

## Intents de donación (sin tabla)

El `intentId` es un token firmado con HMAC-SHA256 usando `APP_SIGNING_SECRET`. Contiene
`{missionId, profileId, method, amountUsdc, exp (15 min)}`.

## Vistas

- `mission_balances`: ver arriba.
- `pilot_stats(profile_id, flights, hectares, on_time_pct)`:
  - `flights` = misiones en `paid` o `partial` como piloto.
  - `hectares` = Σ hectáreas de esas misiones.
  - `on_time_pct` = **misiones** cuya primera entrega llegó dentro del plazo / (esas misiones +
    eventos `expiry` con `payload.expired_from = in_flight` y `payload.pilot_id` = el piloto).
- `public_profiles`: id, display_name, license_status + `pilot_stats`.
