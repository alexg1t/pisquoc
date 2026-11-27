# Data Model: PisquOC MVP

Postgres en Supabase. Montos en **unidades base de USDC** (`bigint`, 6 decimales): 1 USDC =
`1_000_000`. Fechas en `timestamptz` (UTC). RLS activo en todas las tablas: SELECT públicos donde se
indica, y ninguna escritura desde el cliente (ver research R3).

## profiles

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| pollar_user_id | text UNIQUE NOT NULL | `userId` de `/v3/tokens/verify` |
| display_name | text | |
| solana_address | text NOT NULL | Wallet Solana gestionada por Pollar. Recibe los pagos. |
| kyc_status | enum `none\|pending\|approved\|rejected\|simulated_approved` | Para tomar misiones se exige `approved` o `simulated_approved` (FR-003) |
| license_status | enum `none\|pending\|verified\|rejected` | Sello de licencia (FR-004) |
| license_file_path | text NULL | Bucket privado `licenses` |
| is_admin | bool default false | Se calcula a partir de `ADMIN_POLLAR_IDS` en env al hacer upsert |
| created_at | timestamptz | |

SELECT público: solo a través de la vista `public_profiles` (id, display_name, license_status y las
estadísticas de `pilot_stats`). No se exponen `pollar_user_id` ni `kyc_status`.

## missions

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| creator_id | uuid FK profiles | |
| type | enum `quick_report\|mapping` | FR-006 |
| title, description | text | |
| area | jsonb (GeoJSON Polygon) | Validación: anillo cerrado, entre 4 y 200 vértices, dentro del bbox de Perú |
| hectares | numeric(10,2) | Lo calcula el servidor con `@turf/area` (FR-007) |
| altitude_m | int NULL | Solo mapeo. Rango 20–120 |
| overlap_front_pct, overlap_side_pct | int NULL | Solo mapeo. Rango 50–90 |
| goal_usdc | bigint | Mayor que 0 y menor o igual al tope `MAX_GOAL_USDC` (env, demo 5000 USDC) |
| requires_license | bool | FR-010 |
| alert_id | uuid FK alerts NULL | Misión creada desde una alerta |
| status | enum (ver estados) | |
| pilot_id | uuid FK profiles NULL | |
| current_part | enum `single\|raw\|ortho` NULL | Parte que se está entregando |
| reject_count | int default 0 | Rechazos de la parte actual (máximo 1 reenvío) |
| funding_deadline | timestamptz | `created_at + 7 d` |
| flight_deadline | timestamptz NULL | `taken_at + 12 h` |
| ortho_deadline | timestamptz NULL | Entrega de las crudas `+ 48 h` |
| review_deadline | timestamptz NULL | Entrega `+ 72 h` |
| created_at, updated_at, taken_at | timestamptz | |

SELECT público. CHECK: `creator_id <> pilot_id` (FR-005). CHECK: si `type = 'mapping'`, los campos
de vuelo no son NULL.

### Estados y transiciones

La implementación es la función pura `transition()` (research R4). `t` es la hora actual.

| Desde | Evento | Condición | Hacia | Efectos |
|---|---|---|---|---|
| funding | donación confirmada | saldo ≥ meta | available | — |
| funding | tick | t ≥ funding_deadline y saldo < meta | funding_failed | Habilita "settle" para los donantes |
| available | take(pilot) | KYC ok; licencia si se exige; pilot ≠ creator | in_flight | `pilot_id`, `taken_at`, `flight_deadline = t + 12h`, `current_part = single\|raw`, `reject_count = 0` |
| in_flight | submit(part) | t < flight_deadline | in_review | Evento `delivery`; `review_deadline = t + 72h`. Si es mapeo: `ortho_deadline = t + 48h` |
| in_flight | tick | t ≥ flight_deadline | available | Evento `flight_expired` (offchain); se limpia el piloto |
| in_review | approve, o tick con t ≥ review_deadline | — | `paid` (single) / `processing_ortho` (raw) | Evento `approval` o `auto_approval` + `payout` (100 % o 50 %) |
| in_review | reject(reason) | reject_count = 0 | in_flight | `reject_count = 1`; el plazo de vuelo sigue corriendo |
| in_review | reject(reason) | reject_count = 1 | available | Se limpia el piloto; no hay pago |
| processing_ortho | submit(ortho) | t < ortho_deadline | in_review_ortho | Evento `delivery`; `review_deadline = t + 72h`; `reject_count = 0` |
| processing_ortho | tick | t ≥ ortho_deadline | partial | El 50 % restante queda retenido; habilita "settle" |
| in_review_ortho | approve, o tick con t ≥ review_deadline | — | paid | `approval` o `auto_approval` + `payout` 50 % |
| in_review_ortho | reject(reason) | reject_count = 0 | processing_ortho | `reject_count = 1` |
| in_review_ortho | reject(reason) | reject_count = 1 | partial | Igual que al vencer el plazo del ortomosaico |

Estados finales: `paid`, `partial`, `funding_failed` (en los dos últimos los donantes pueden hacer
"settle" de los fondos retenidos).

Pago de mapeo: `part1 = floor(total / 2)` y `part2 = total − part1`, sobre el **total confirmado**
de la misión, que es igual a la meta.

## deliveries

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| mission_id | uuid FK | |
| pilot_id | uuid FK | |
| part | enum `single\|raw\|ortho` | |
| attempt | int (1 o 2) | UNIQUE (mission_id, part, attempt) |
| note | text | Obligatoria en `single` |
| manifest_sha256 | text | SHA-256 de la lista ordenada de los sha256 de los archivos (va en el memo) |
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
| storage_path | text | Bucket `deliveries` (público, solo lectura) |
| mime, size_bytes | text, bigint | Se valida contra la lista de permitidos y el límite del plan (FR-021) |
| sha256 | text | Lo calcula el **servidor** (R7) |

SELECT público.

## mission_events (timeline + ledger + outbox)

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| mission_id | uuid FK | |
| type | enum `donation\|delivery\|approval\|auto_approval\|rejection\|payout\|refund\|reassignment\|take\|flight_expired\|withdrawal_simulated` | |
| actor_id | uuid FK profiles NULL | NULL = sistema |
| amount_usdc | bigint NULL | En donation, payout, refund y reassignment |
| related_event_id | uuid FK mission_events NULL | refund o reassignment → donation de origen; payout → approval |
| payload | jsonb | Por ejemplo `{method:'pollar'\|'fiat_simulado'\|'reassignment', part, delivery_id, target_mission_id}` |
| idempotency_key | text UNIQUE NOT NULL | Ver claves abajo |
| onchain | bool | true para donation, delivery, approval, auto_approval, payout, refund y reassignment (FR-027) |
| status | enum `pending\|sending\|confirmed\|failed\|offchain` | |
| transfer_signature | text NULL | Transferencia USDC (la del donante en una donación real; la de la tesorería en payout o refund) |
| memo_signature | text NULL | Transacción del memo. En payout y refund es la misma transacción que la transferencia |
| attempts | int default 0 | |
| last_error | text NULL | |
| created_at, confirmed_at | timestamptz | |

SELECT público (es la línea de tiempo, FR-028).

**Claves de idempotencia** (FR-018):
- `donation:<transfer_signature>` (real) / `donation:sim:<uuid del intent>` (simulada)
- `delivery:<delivery_id>`
- `approval:<delivery_id>` (sirve también para `auto_approval`: una sola por entrega)
- `payout:<mission_id>:<single|raw|ortho>`
- `settle:<donation_event_id>` (sirve para `refund` y para `reassignment`, así no se pueden hacer
  los dos sobre la misma donación)
- `excess:<donation_event_id>` (reembolso automático de lo que excede la meta)

**Saldo por misión** (vista `mission_balances`, FR-017), solo con eventos `confirmed`:
- `donated = Σ donation`
- `paid = Σ payout`
- `refunded = Σ refund + Σ reassignment` (cuando esta misión es el origen)
- `retained = donated − paid − refunded`

La igualdad se cumple por construcción. Si una donación excede la meta por una carrera, se crea un
`refund` automático con la clave `excess:`.

## alerts

| Campo | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| source | enum `senamhi\|indeci\|cenepred` | |
| hazard | text | Por ejemplo "lluvias intensas" o "huaico" |
| timing | enum `forecast\|occurred` | Sirve para sugerir el tipo de misión (mapeo preventivo o reporte rápido) |
| department, province, district | text NULL | |
| ubigeo | text NULL | Se resuelve con la tabla estática de centroides |
| lat, lng | double NULL | NULL = la zona no se reconoció (solo aparece en la lista) |
| issued_at, fetched_at | timestamptz | |
| url | text | |
| raw | jsonb | Lo que extrajo Firecrawl |

UNIQUE (source, url, hazard, ubigeo). SELECT público.

## follows

`(profile_id uuid, mission_id uuid)` PK compuesta. SELECT solo vía API (no es público).

## Vistas

- `mission_balances`: ver arriba.
- `pilot_stats(profile_id, flights, hectares, on_time_pct)`:
  - `flights` = misiones en `paid` o `partial` como piloto.
  - `hectares` = Σ hectáreas de esas misiones.
  - `on_time_pct` = entregas hechas dentro del plazo / (esas entregas + eventos `flight_expired` del
    piloto).
