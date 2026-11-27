# Quickstart: validar PisquOC MVP de punta a punta

Guía de ejecución y validación. El código lo definen `tasks.md` y la implementación. Contratos:
[contracts/api.md](contracts/api.md) y [contracts/memo.md](contracts/memo.md). Datos:
[data-model.md](data-model.md).

## Prerrequisitos

- Node.js 20.18 o superior y npm.
- Un proyecto en Supabase Cloud con las extensiones `pg_cron` y `pg_net` activas.
- Una app de Pollar en **Test mode** (dashboard.pollar.xyz):
  - claves `pub_testnet_...` y `sec_testnet_...`;
  - token USDC de devnet habilitado con "sponsor transfers";
  - wallet GAS con SOL de devnet.
- Una wallet tesorería de devnet (generada una sola vez), con SOL de airdrop y USDC de devnet del
  faucet de Circle. Mint: `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`.
- Una API key de Firecrawl.
- Una cuenta de Vercel.

## Variables de entorno

Solo en el servidor salvo que lleven el prefijo `NEXT_PUBLIC_`.

| Variable | Uso |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Lecturas públicas |
| `SUPABASE_SERVICE_ROLE_KEY` | Escrituras desde los route handlers |
| `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` | SDK cliente |
| `POLLAR_SECRET_KEY` | `/v3/tokens/verify` |
| `TREASURY_SECRET_KEY` | Clave de la tesorería de devnet (base58). **Nunca** en el cliente ni en el repo |
| `NEXT_PUBLIC_TREASURY_ADDRESS` | Se publica en el footer |
| `SOLANA_RPC_URL` | Devnet: el público o el de Helius |
| `USDC_MINT` | Mint de devnet |
| `FIRECRAWL_API_KEY` | Alertas |
| `CRON_SECRET` | Header de las rutas `/api/cron/*` |
| `ADMIN_POLLAR_IDS` | Lista de userIds de Pollar que son admin |
| `DEMO_MODE`, `DEMO_FIAT_SIMULATED` | `true` en la demo |
| `MAX_GOAL_USDC` | Tope de la meta de una misión |

## Arranque local

1. `npm install`
2. Aplicar las migraciones de `supabase/migrations/` al proyecto (Supabase CLI: `supabase db push`).
3. Programar los crons (SQL de la migración de cron): `tick` cada minuto y `alerts` cada hora,
   apuntando a la URL pública del deploy, o a un túnel en local.
4. `npm run dev` y abrir http://localhost:3000.
5. Iniciar sesión como admin y pulsar **Cargar demo** (`POST /api/admin/demo/seed`).

## Pruebas automáticas

`npx vitest run` debe pasar en verde. Cubre la máquina de estados, el 50/50, los plazos, las claves de
idempotencia, la plantilla KML y el formato del memo (constitución VII).

## Escenarios de validación

| # | Historia | Pasos | Resultado esperado |
|---|---|---|---|
| V1 | US1 | Crear un reporte rápido con meta de 10 USDC. Donar 4 con Pollar desde la cuenta A y 6 con "Yape (simulado)" desde la cuenta B | La barra pasa de 4/10 a 10/10 y la misión queda en `available`. La línea de tiempo muestra 2 eventos `donation` con su enlace al explorer; el segundo con `fiat: simulado`. Ninguna pantalla pide SOL ni frase semilla |
| V2 | US1 / FR-014 | En una misión con 9/10, intentar donar 5 | El intent recorta a 1 y la UI lo avisa antes de pagar |
| V3 | US2 | El piloto C (KYC aprobado) toma la misión, sube 2 fotos y una nota. El creador aprueba | `in_flight` con cuenta regresiva de 12 h, luego `in_review` y luego `paid`. Aparecen los eventos `delivery` (con hash), `approval` y `payout`. En el explorer, el payout muestra la transferencia de 10 USDC a la wallet de C y el memo |
| V4 | US2 | Dos pestañas con pilotos distintos pulsan "Tomar" a la vez | Uno la obtiene. El otro recibe `MISSION_TAKEN` |
| V5 | US2 | Rechazar con motivo y luego rechazar el reenvío | El primer rechazo devuelve la misión a `in_flight`. El segundo la deja en `available`, sin pago |
| V6 | US3 | Misión de mapeo de 20 USDC: descargar el KML, subir crudas y aprobar. Luego subir el ortomosaico del fundador y aprobar | El KML abre en Google Earth con el polígono. El pago 1 es de 10 USDC y la misión queda en `processing_ortho` (48 h). El pago 2 es de 10 USDC y la misión queda en `paid`. El ortomosaico aparece sobre el mapa y el deslizador satélite vs. dron muestra las dos fechas |
| V7 | US4 | Con `advance-clock`: tomar y adelantar 13 h; entregar y adelantar 73 h; en mapeo, adelantar 49 h tras el pago 1; misión sin meta, adelantar 8 días | Pasa a `available` con un `flight_expired`. Hay `auto_approval` + `payout`. Queda en `partial` con 50 % retenido. Queda en `funding_failed`, y el donante puede hacer "settle" (reembolso o reasignación) |
| V8 | US4 / FR-018 | Llamar dos veces seguidas a `/api/cron/tick` con un evento pendiente | Un solo payout en la cadena y la clave de idempotencia sin duplicar |
| V9 | US5 | Ejecutar `/api/cron/alerts`, abrir el mapa y crear una misión desde una alerta | Las alertas aparecen como puntos con su fuente y fecha. El formulario sale prellenado (zona y tipo sugerido) y no se publica sin confirmar. Si Firecrawl falla, se muestran las alertas guardadas con su fecha de lectura |
| V10 | US6 | Abrir el feed del donante A y el perfil del piloto C | El feed lista las misiones que A financió, con su estado. El perfil de C muestra vuelos, hectáreas, el % de entregas a tiempo y el sello si lo tiene |
| V11 | SC-003 | Consultar la vista `mission_balances` | En todas las filas, donated = paid + refunded + retained |
| V12 | SC-007 | Quitar `FIRECRAWL_API_KEY` y usar solo fiat simulado | La demo completa sigue funcionando con los datos de respaldo |

## Deploy

1. Importar el repo en Vercel y cargar las variables de entorno.
2. Actualizar en Supabase la URL de los crons a la URL de producción.
3. Repetir V1, V3 y V6 sobre la URL pública. Grabar el video de respaldo (constitución VIII).
