# Contract: HTTP API (Next.js route handlers)

**Lecturas públicas:** el cliente lee directo de Supabase con la anon key (RLS, SELECT públicos):
`missions`, `mission_events`, `deliveries`, `delivery_files`, `alerts`, `mission_balances`,
`public_profiles`.

**Escrituras:** todas pasan por estas rutas.

## Autenticación

- Header `Authorization: Bearer <access token de Pollar>`.
- El servidor llama a `POST https://server.api.pollar.xyz/v3/tokens/verify` con
  `x-pollar-api-key: $POLLAR_SECRET_KEY`. Cachea el resultado hasta `expiresAt` (máximo 5 min).
- Respuesta 401 si el token es inválido o expiró. 403 si el rol o la condición no se cumple.
- Respaldo (research R1): si el spike del token falla, se usa la sesión de Supabase Auth con el
  mismo contrato. Solo cambia el verificador.

Todos los errores responden `{ "error": { "code": "STRING", "message": "texto en español" } }`.

## Sesión y perfil

| Método y ruta | Body | Respuesta | Reglas |
|---|---|---|---|
| POST `/api/session` | `{ displayName? }` | `Profile` | Hace upsert por `pollar_user_id`. Toma `solana_address` de la wallet SOLANA del token verificado, nunca del body |
| POST `/api/profile/kyc/start` | — | `{ mode: 'pollar' \| 'simulated' }` | Con `pollar`, el cliente abre `<KycModal>`. Con `simulated`, queda `pending` hasta que un admin apruebe |
| POST `/api/profile/license/upload-url` | `{ mime, size }` | `{ path, signedUrl }` | Bucket privado `licenses` |
| POST `/api/profile/license` | `{ path }` | `Profile` | `license_status = pending` |

## Misiones

| Método y ruta | Body | Respuesta | Reglas |
|---|---|---|---|
| POST `/api/missions` | `{ type, title, description, area (GeoJSON Polygon), goalUsdc (string, unidades base), requiresLicense, altitudeM?, overlapFrontPct?, overlapSidePct?, alertId? }` | `Mission` | Valida el polígono y los rangos (data-model). Calcula las hectáreas. `funding_deadline = now + 7d` |
| GET `/api/missions/:id/kml` | — | `application/vnd.google-earth.kml+xml` | Solo para misiones de mapeo (FR-008) |
| POST `/api/missions/:id/take` | — | `Mission` | Compare-and-set `status = 'available'`. 409 `MISSION_TAKEN` si se pierde la carrera. 403 `KYC_REQUIRED` / `LICENSE_REQUIRED` / `CREATOR_CANNOT_TAKE` |
| POST `/api/missions/:id/follow` | — | 204 | |
| DELETE `/api/missions/:id/follow` | — | 204 | |
| GET `/api/me/feed` | — | `Mission[]` | Las misiones que sigue el usuario o que financió (FR-033) |

## Donaciones

| Método y ruta | Body | Respuesta | Reglas |
|---|---|---|---|
| POST `/api/missions/:id/donations/intent` | `{ method: 'pollar' \| 'fiat_simulado', amountUsdc }` | `{ intentId, maxUsdc, amountUsdc (recortado al máximo), treasuryAddress, mint }` | `status = 'funding'`. Recorta el monto a lo que falta (FR-014) |
| POST `/api/missions/:id/donations` | `{ intentId, method: 'pollar', signature }` | `MissionEvent` | El servidor verifica en la cadena: confirmada, mint USDC, destino = ATA de la tesorería, origen = wallet del usuario, monto = el del intent. Clave `donation:<signature>`. Si con el monto se pasa de la meta: `refund` automático del excedente |
| POST `/api/missions/:id/donations` | `{ intentId, method: 'fiat_simulado' }` | `MissionEvent` | Solo con `DEMO_FIAT_SIMULATED=true`. Acredita desde el fondo de demo. Memo con `fiat: 'simulado'` |
| POST `/api/donations/:eventId/settle` | `{ choice: 'refund' \| 'reassign', targetMissionId? }` | `MissionEvent` | Solo el donante, solo si la misión está en `funding_failed` o `partial`, y por la parte proporcional retenida. Clave `settle:<eventId>`. El destino debe estar en `funding` y en la misma zona (≤ 50 km) |

## Entregas y revisión

| Método y ruta | Body | Respuesta | Reglas |
|---|---|---|---|
| POST `/api/missions/:id/deliveries/upload-urls` | `{ part, files: [{ name, mime, size }] }` | `{ files: [{ path, signedUrl }] }` | Solo el piloto asignado, dentro del plazo. Valida mime y tamaño (FR-021) |
| POST `/api/missions/:id/deliveries` | `{ part, note, paths: string[], orthoBounds?, orthoCapturedOn? }` | `Delivery` | El servidor calcula el sha256 de cada archivo y el manifest. Aplica `transition(submit)`. Crea el evento `delivery` (onchain) |
| POST `/api/deliveries/:id/review` | `{ decision: 'approve' \| 'reject', reason? }` | `Mission` | Solo el creador. `reason` obligatorio si rechaza. Al aprobar crea `approval` + `payout` y los procesa enseguida |
| POST `/api/withdrawals` | `{ amountUsdc, destination: 'yape' \| 'bcp' }` | `MissionEvent` | Retiro simulado (research R1). Evento `withdrawal_simulated`, offchain |

## Admin (solo `is_admin`)

| Método y ruta | Body | Reglas |
|---|---|---|
| POST `/api/admin/profiles/:id/kyc` | `{ status: 'simulated_approved' \| 'rejected' }` | |
| POST `/api/admin/profiles/:id/license` | `{ status: 'verified' \| 'rejected' }` | |
| POST `/api/admin/demo/seed` | — | Carga el set de demo (FR-035). Solo con `DEMO_MODE=true` |
| POST `/api/admin/demo/advance-clock` | `{ hours }` | Solo con `DEMO_MODE=true`. Suma un desfase al "now" de la máquina y ejecuta un tick (para la demo y la validación de US4) |

## Cron (los llama pg_cron vía pg_net)

| Método y ruta | Header | Frecuencia | Hace |
|---|---|---|---|
| POST `/api/cron/tick` | `x-cron-secret: $CRON_SECRET` | cada minuto | 1) Aplica los vencimientos a las misiones con plazos vencidos. 2) Procesa los `mission_events` en `pending` o `failed` (con menos de 5 intentos): firma y envía el memo y la transferencia. Antes de reintentar un evento que ya tiene firma, la consulta en la cadena. Es idempotente |
| POST `/api/cron/alerts` | `x-cron-secret` | cada hora | Firecrawl sobre las fuentes configuradas. Hace upsert de alertas. Si falla, conserva las anteriores (FR-032) |

## Tipos (resumen)

- `Mission`: las columnas de `missions` más `balance: { donatedUsdc, paidUsdc, refundedUsdc, retainedUsdc }`.
- `MissionEvent`: las columnas de `mission_events` más `explorerUrl` (devnet) si hay firma.
- `Delivery`: columnas más `files[]` con `publicUrl` y `sha256`.
- Los montos se envían siempre como **string** en unidades base, para evitar la pérdida de precisión
  de `number`.
