# Contract: HTTP API (Next.js route handlers)

**Lecturas públicas:** el cliente lee directo de Supabase con la anon key (RLS): `missions`,
`mission_events`, `deliveries`, `delivery_files`, `alerts`, `mission_balances`, `public_profiles`.

**Escrituras:** todas pasan por estas rutas. Las que cambian estado o dinero **encolan una
instrucción del programa** ([program.md](program.md)) en `mission_events`, la procesan en el
momento (`processPending`) y devuelven el evento con su estado.

## Autenticación

- Header `Authorization: Bearer <access token de Pollar>`.
- El servidor llama a `POST https://server.api.pollar.xyz/v3/tokens/verify` con
  `x-pollar-api-key: $POLLAR_SECRET_KEY`. Cachea el resultado hasta `expiresAt` (máximo 5 min).
- Respuesta 401 si el token es inválido o expiró. 403 si el rol o la condición no se cumple.
- Respaldo (research R1): si el spike del token falla, se usa la sesión de Supabase Auth con el
  mismo contrato. Solo cambia el verificador. La dirección Solana se resuelve en el servidor con
  `GET /v3/users` de Pollar, buscando por el email verificado. Si no hay coincidencia, 403
  `WALLET_NOT_LINKED`.

Todos los errores responden `{ "error": { "code": "STRING", "message": "texto en español" } }`. Los
errores del programa se traducen 1 a 1 (por ejemplo `ExceedsRemaining` → 409 `EXCEEDS_REMAINING`).

## Sesión y perfil

| Método y ruta | Body | Respuesta | Reglas |
|---|---|---|---|
| POST `/api/session` | `{ displayName? }` | `Profile` | Upsert por `pollar_user_id`. `solana_address` sale de la wallet SOLANA del token verificado, nunca del body |
| POST `/api/profile/kyc/start` | — | `{ mode: 'pollar' \| 'simulated' }` | |
| POST `/api/profile/license/upload-url` | `{ mime, size }` | `{ path, signedUrl }` | Bucket privado `licenses` |
| POST `/api/profile/license` | `{ path }` | `Profile` | `license_status = pending` |

## Misiones

| Método y ruta | Body | Respuesta | Reglas |
|---|---|---|---|
| POST `/api/missions` | `{ type, title, description, area, goalUsdc, requiresLicense, altitudeM?, overlapFrontPct?, overlapSidePct?, alertId?, demo? }` | `Mission` | Valida según data-model. Si `demo` es true, solo para admin, con duraciones de demo (`DEMO_DURATIONS` en env, por ejemplo `300,120,180,120,600,120` s). Encola y procesa `create_mission` |
| GET `/api/missions/:id/kml` | — | KML | Solo en mapeo (FR-008) |
| POST `/api/missions/:id/take` | — | `MissionEvent` | El servidor valida KYC, licencia (si se exige) y que el usuario no sea el creador. Encola `take(pilot = solana_address)`. Si el programa responde `InvalidState`, o si ya existe un evento `take` de otro usuario con la misma clave: 409 `MISSION_TAKEN` |
| POST `/api/missions/:id/follow` | — | 204 | |
| DELETE `/api/missions/:id/follow` | — | 204 | |
| GET `/api/me/feed` | — | `Mission[]` | Las misiones que el usuario sigue o financió |

## Donaciones

| Método y ruta | Body | Respuesta | Reglas |
|---|---|---|---|
| POST `/api/missions/:id/donations/intent` | `{ method: 'pollar' \| 'fiat_simulado', amountUsdc }` | `{ intentId, maxUsdc, amountUsdc, destination, mint }` | Recorta el monto a `goal − funded` (FR-014). `destination` = dirección del operador |
| POST `/api/missions/:id/donations` | `{ intentId, method: 'pollar', paymentSignature }` | `MissionEvent` | Verifica `sendPayment` en la cadena (R2). Encola `deposit(donation_id = event.id, amount, donor = solana_address, source = Pollar)`. Si el depósito falla por `ExceedsRemaining`, deposita lo que falta y devuelve el resto con `excess_refund`. Si falla de forma permanente por otra razón (`DeadlinePassed`, `InvalidState`), devuelve el monto completo con `excess_refund`. Las dos son transferencias del operador al donante |
| POST `/api/missions/:id/donations` | `{ intentId, method: 'fiat_simulado' }` | `MissionEvent` | Solo con `DEMO_FIAT_SIMULATED=true`. `deposit(..., donor = operador, source = Simulated)` |
| POST `/api/donations/:eventId/settle` | `{ choice: 'refund' \| 'reassign', targetMissionId? }` | `MissionEvent` | Solo el donante. `refund` encola `refund` (la puede ejecutar cualquiera, aquí la ejecuta el operador). `reassign` encola `reassign`, con destino en `funding` a ≤ 50 km. Clave `settle:` |

## Entregas y revisión

| Método y ruta | Body | Respuesta | Reglas |
|---|---|---|---|
| POST `/api/missions/:id/deliveries/upload-urls` | `{ part, files: [{ name, mime, size }] }` | `{ files: [{ path, signedUrl }] }` | Solo el piloto asignado y dentro del plazo (según el espejo). Mime y tamaño válidos, máximo 200 MB por entrega |
| POST `/api/missions/:id/deliveries` | `{ part, note, paths, orthoBounds?, orthoCapturedOn? }` | `Delivery` | Calcula los sha256 (por streaming) y el manifest. Encola `submit_delivery(hash = manifest)` |
| POST `/api/deliveries/:id/review` | `{ decision: 'approve' \| 'reject', reason? }` | `MissionEvent` | Solo el creador. `reason` obligatorio al rechazar. Encola `approve` (el pago va en la misma instrucción) o `reject` |
| POST `/api/withdrawals` | `{ amountUsdc, destination: 'yape' \| 'bcp' }` | `MissionEvent` | Simulado. Evento `withdrawal_simulated`, offchain |

## Admin (solo `is_admin`)

| Método y ruta | Body | Reglas |
|---|---|---|
| POST `/api/admin/profiles/:id/kyc` | `{ status: 'simulated_approved' \| 'rejected' }` | |
| POST `/api/admin/profiles/:id/license` | `{ status: 'verified' \| 'rejected' }` | |
| POST `/api/admin/demo/seed` | — | Solo con `DEMO_MODE=true`. Crea el set de demo en la cadena y en la DB (FR-035) |

## Cron (los llama pg_cron vía pg_net)

| Método y ruta | Header | Frecuencia | Hace |
|---|---|---|---|
| POST `/api/cron/tick` | `x-cron-secret: $CRON_SECRET` | cada minuto | 1) Sincroniza las misiones activas desde la cadena (`getMultipleAccounts`) y registra los cambios que hicieron terceros. 2) Envía `crank_expire` o `crank_auto_approve` a las misiones con plazo vencido. 3) Procesa los eventos `pending` y `failed` (con menos de 5 intentos), usando `nextAction`. Es idempotente |
| POST `/api/cron/alerts` | `x-cron-secret` | cada hora | Firecrawl. Upsert de alertas. Si falla, conserva las anteriores (FR-032) |

## Tipos (resumen)

- `Mission`: las columnas de `missions` más `balance: { donatedUsdc, paidUsdc, refundedUsdc, retainedUsdc }` y `explorerUrl` de la PDA.
- `MissionEvent`: las columnas de `mission_events` más `explorerUrl` si hay firma.
- `Delivery`: columnas más `files[]` con `publicUrl` y `sha256`.
- Los montos se envían siempre como **string** en unidades base.
