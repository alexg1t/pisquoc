# Quickstart: validar PisquOC MVP de punta a punta

Guía de ejecución y validación. El código lo definen `tasks.md` y la implementación. Contratos:
[contracts/program.md](contracts/program.md) y [contracts/api.md](contracts/api.md). Datos:
[data-model.md](data-model.md).

## Prerrequisitos

- Node.js 20.18 o superior y npm.
- WSL Ubuntu con Solana CLI 4.0.0, Anchor 1.0.1 y Node (nvm). Ya están instalados. La wallet de la
  CLI (`~/.config/solana/id.json`, `H4Wr…kt`) tiene SOL de devnet y es el `admin` del programa.
- Un proyecto en Supabase Cloud con las extensiones `pg_cron` y `pg_net` activas.
- Una app de Pollar en **Test mode** (dashboard.pollar.xyz):
  - claves `pub_testnet_...` y `sec_testnet_...`;
  - USDC de devnet con "sponsor transfers";
  - SOL en la wallet GAS.
- La keypair del operador (`scripts/create-operator.ts`), con SOL de airdrop, su ATA de USDC y USDC
  de devnet del faucet de Circle (para el fondo de demo). Mint:
  `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`.
- Una API key de Firecrawl.
- Una cuenta de Vercel.

## Programa en devnet

Desde WSL, en `/mnt/d/hacksol/anchor`:

1. `anchor build` y luego `anchor test` (LiteSVM). Todo debe pasar en verde.
2. `anchor deploy --provider.cluster devnet`. Anotar el Program ID en `anchor/README.md` y en
   `.env.local`. Respaldar `target/deploy/pisquoc_escrow-keypair.json` en `~/.config/solana/`.
3. `cp target/idl/pisquoc_escrow.json idl/` y, en Windows, `npm run codegen`.
4. `npx tsx scripts/initialize-config.ts` (wallet admin) con `operator = <pubkey del operador>`.

## Variables de entorno

Solo en el servidor salvo que lleven el prefijo `NEXT_PUBLIC_`.

| Variable | Uso |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Lecturas públicas |
| `SUPABASE_SERVICE_ROLE_KEY` | Escrituras desde los route handlers |
| `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` | SDK cliente |
| `POLLAR_SECRET_KEY` | `/v3/tokens/verify` y `/v3/users` |
| `NEXT_PUBLIC_PISQUOC_PROGRAM_ID` | Program ID en devnet |
| `OPERATOR_SECRET_KEY` | Keypair del operador (base58). **Nunca** en el cliente ni en el repo |
| `NEXT_PUBLIC_OPERATOR_ADDRESS` | Se publica en el footer |
| `SOLANA_RPC_URL` | Devnet: el público o el de Helius |
| `SOLANA_RPC_FALLBACK_URL` | RPC alternativo de devnet (respaldo, constitución VIII) |
| `USDC_MINT` | Mint de devnet |
| `FIRECRAWL_API_KEY` | Alertas |
| `CRON_SECRET` | Header de las rutas `/api/cron/*` |
| `APP_SIGNING_SECRET` | HMAC de los intents de donación |
| `ADMIN_POLLAR_IDS` | userIds de Pollar que son admin |
| `DEMO_MODE`, `DEMO_FIAT_SIMULATED` | `true` en la demo |
| `DEMO_DURATIONS` | Segundos de demo `funding,flight,ortho,review` (por ejemplo `300,120,180,120`) |
| `MAX_GOAL_USDC` | Tope de la meta |

## Arranque local

1. `npm install`
2. `supabase db push` para aplicar las migraciones de `supabase/migrations/`.
3. Programar los crons (migración de cron): `tick` cada minuto y `alerts` cada hora, hacia la URL
   pública o hacia un túnel.
4. `npm run dev` y abrir http://localhost:3000.
5. Iniciar sesión como admin y pulsar **Cargar demo** (`POST /api/admin/demo/seed`).

## Pruebas automáticas

- Programa: `anchor test` en WSL (paso 1).
- Off-chain: `npm test` (Vitest: KML, intents y `nextAction`).

## Escenarios de validación

Para los escenarios con plazos se usan **misiones demo**, creadas por un admin con `demo: true`.

| # | Historia | Pasos | Resultado esperado |
|---|---|---|---|
| V1 | US1 | Crear un reporte rápido con meta de 10 USDC. Donar 4 con Pollar (cuenta A) y 6 con "Yape (simulado)" (cuenta B) | La barra llega a 10/10 y la misión pasa a `available`. Hay 2 eventos `donation` con su enlace. En el explorer, `Mission.funded = 10`, la bóveda tiene 10, y la segunda `Donation.source = Simulated`. Nunca se pide SOL ni frase semilla |
| V2 | US1 / FR-014 | En una misión con 9/10, intentar donar 5 | El intent recorta a 1 y la UI lo avisa |
| V3 | US2 | El piloto C (KYC ok) toma la misión, sube 2 fotos y una nota. El creador aprueba | `in_flight` (cuenta regresiva), luego `in_review`. Durante la confirmación se ve "pago en proceso", y después `paid`. En el explorer, la instrucción `approve` transfiere 10 USDC de la bóveda a la ATA de C, y `Mission.final_hash` = manifest |
| V4 | US2 | Dos pilotos pulsan "Tomar" a la vez | Uno la obtiene. El otro recibe `MISSION_TAKEN` |
| V5 | US2 | Rechazar con motivo y luego rechazar el reenvío | El primer rechazo vuelve a `in_flight`. El segundo deja la misión en `available`, sin pago |
| V6 | US3 | Mapeo de 20 USDC: KML, crudas, aprobar; ortomosaico del fundador, aprobar | El KML abre en Google Earth. El pago 1 es de 10 y queda `processing_ortho`. El pago 2 es de 10 y queda `paid`. El ortomosaico se ve sobre el mapa y el deslizador muestra las dos fechas |
| V7 | US4 | Misiones demo: tomar y esperar el plazo de vuelo; entregar y esperar la revisión; en mapeo, esperar el ortomosaico tras el pago 1; sin meta, esperar el plazo de meta | Vuelve a `available` (evento `expiry`). Hay `auto_approval` con pago. Queda `partial` con 50 % retenido. Queda `funding_failed` y el donante hace "settle" (reembolso proporcional en el explorer o reasignación) |
| V8 | US4 / FR-038 | Ejecutar `crank_expire` sobre una misión vencida con `npx tsx scripts/crank.ts <mission>`, usando una wallet que no es el operador | La instrucción se acepta. El tick siguiente sincroniza el espejo y registra el `expiry`, sin duplicar |
| V9 | US5 | `/api/cron/alerts`, mapa, crear misión desde una alerta | Puntos con fuente, fecha del aviso y fecha de lectura. Formulario prellenado y sin publicar hasta confirmar. Si Firecrawl falla, se usan las alertas guardadas |
| V10 | US6 | Feed del donante A y perfil del piloto C | Las misiones financiadas con su estado. Las estadísticas de C son correctas |
| V11 | SC-003 | Comparar `mission_balances` con la cadena | `funded = paid + refunded + saldo de la bóveda` (salvo el polvo de redondeo) |
| V12 | SC-007 | Sin `FIRECRAWL_API_KEY`, solo con fiat simulado y con `SOLANA_RPC_URL` caído | La demo funciona con el seed, el RPC alternativo y los datos guardados |
| V13 | SC-009 | En el test del programa: `approve` con una `pilot_token` que no es la del piloto, y `refund` hacia otra wallet | Las dos fallan con `WrongPilot` / `WrongDonor` y no se mueven fondos |

## Deploy

1. Importar el repo en Vercel con las variables de entorno.
2. Apuntar los crons a la URL de producción.
3. Repetir V1, V3 y V6 en la URL pública. Grabar el video de respaldo.
