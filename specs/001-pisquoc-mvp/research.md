# Research: PisquOC MVP

Fecha: 2026-11-27. Fuentes: documentación de Pollar (docs.pollar.xyz, Server API v3,
github.com/pollar-xyz/pollar), skill `solana-dev` (v2.8.0) y el diseño aprobado (con su cambio en la
sección 9c).

## R0. Programa onchain obligatorio (cambio del 2026-11-27)

**Decision**: un programa Anchor `pisquoc_escrow` en Solana devnet, con escrow y operador
(diseño 9c). Hay una bóveda USDC (PDA) por misión. La máquina de estados, los plazos (con `Clock`) y
los pagos viven en el programa. El servidor firma como `operator` en nombre de los usuarios Pollar.
`crank_expire`, `crank_auto_approve` y `refund` son permissionless. El workspace de Anchor vive en
`anchor/` (programa en `anchor/programs/pisquoc_escrow/src/lib.rs`). Se compila, se testea con
LiteSVM y se despliega en devnet **desde WSL**, que ya tiene Solana CLI 4.0.0, Anchor 1.0.1,
cargo-build-sbf y Surfpool (verificado con un build de prueba el 2026-11-27). El IDL se copia a
`anchor/idl/pisquoc_escrow.json`, y el cliente TypeScript se genera con **Codama**
(`@codama/nodes-from-anchor` + `@codama/renderers-js`) para usarlo con `@solana/kit`.

**Rationale**: la hackathon exige un Program Address. Las wallets gestionadas de Pollar no firman
instrucciones propias (R1), así que hace falta el operador. Aun así, el programa limita el destino
del dinero al piloto o a los donantes. La toolchain local permite builds reproducibles, tests con el
`Clock` adelantado y que el agente controle todo directo. Codama + kit es lo que recomienda
`solana-dev`.

**Alternatives considered**:
- Programa de registro sin escrow (opción 2): el dinero seguiría en custodia.
- Escrow con wallets externas (opción 3): rompe el "cero cripto".
- Solana Playground: queda de respaldo si WSL falla. Sus tests corren contra devnet y chocarían con
  el `Config` único de producción.
- `@coral-xyz/anchor` como cliente: depende de web3.js v1 y es legado según `solana-dev`.

**Detalles decididos**:
- **Versión de Anchor:** 1.0.1 (la de `avm` en WSL). `anchor-lang` lleva el feature
  `init-if-needed` en `Cargo.toml`.
- **Plazos reales fijos:** con `demo = false`, el programa exige exactamente 7 d / 12 h / 48 h /
  72 h. Con `demo = true` acepta duraciones de 5 s o más, solo para la demo en vivo. Los tests usan
  LiteSVM y adelantan el `Clock`, así que prueban los plazos reales.
- **Plazo del ortomosaico:** se fija al **aprobar** las crudas (`ortho_deadline = now + ortho_secs`
  dentro de `approve` y `crank_auto_approve`, parte Raw), no al entregarlas.
- **Claves:** el admin es la wallet de la CLI en WSL (`H4Wr…kt`), que despliega e inicializa. El
  operador es otra keypair (`scripts/create-operator.ts`), que vive en el env del servidor. La
  keypair del programa (`anchor/target/deploy/pisquoc_escrow-keypair.json`) no va al repo; se
  respalda en `~/.config/solana/` dentro de WSL.
- **Reembolso proporcional:** `share = donation.amount × (funded − paid) / funded`, en u128. El polvo
  de redondeo queda en la bóveda.
- **Idempotencia onchain:** la PDA `Donation` (seeds con `donation_id`) no se puede crear dos veces.
  `approve`, `refund` y los cranks validan el estado, así que repetirlos falla sin mover fondos.
- **Fees:** el operador paga el fee y el rent de las ATAs (`init_if_needed`). En los cranks
  públicos los paga quien los ejecuta.
- **Fuera del programa:** devolver los fondos que nunca entraron a la bóveda. Son el excedente de
  una donación que llegó cuando otra ya había completado la meta, o una donación cuyo `deposit`
  falló para siempre (`DeadlinePassed`, `InvalidState`). Lo hace el operador con una transferencia
  normal desde su cuenta, como evento `excess_refund` (constitución II).
- **Donaciones directas a la bóveda:** se descartan. `deposit` mueve fondos del operador a la bóveda,
  así que una transferencia directa se contaría dos veces.

## R1. Qué cubre Pollar en Solana

Lo que confirma la documentación de Pollar (Test mode = Solana **devnet**):

| Necesidad | ¿Pollar la cubre? | Detalle |
|---|---|---|
| Login sin cripto con wallet Solana gestionada | **Sí** | `pollar.login({ provider: 'google' \| 'email' })`. "Email, Google or GitHub gives the user a Pollar-managed Solana wallet at sign-in". |
| Enviar USDC con fee patrocinado | **Sí** | `pollar.sendPayment({ chain: 'SOLANA', destination, amount, mint })`, con `amount` en unidades base (6 decimales). Requiere "sponsor transfers" en el dashboard y SOL en la wallet GAS. Devuelve la firma en `hash`. |
| Verificar en el servidor al usuario logueado | **Parcial** | `POST https://server.api.pollar.xyz/v3/tokens/verify` con `x-pollar-api-key: sec_...` devuelve `{ userId, wallet, ... }`. No se documenta qué método del SDK entrega el access token (los tokens son DPoP-bound). |
| Firmar instrucciones de un programa propio | **No** | Para Solana, "buildTx/signTx/submitTx: n/a (use sendPayment)". `signSolanaTransaction` solo funciona con wallets externas. |
| Rampa fiat en Perú (tarjeta, Yape o Plin a USDC) | **No** | No hay proveedor para PEN. Los live cubren BRL, COP, MXN y BOB. |
| Retiro de USDC a soles | **No** | No hay corredor PEN. |
| Memo (SPL Memo) | **No** | "Memo: Solana n/a". (Ya no hace falta: R0.) |
| KYC | **Parcial** | `getKycProviders(country)`, `startKyc()` y `<KycModal>`. Solo está documentado "tu propia cuenta de Didit". No se confirma Perú ni un mock en Test mode. |
| Webhooks de pagos entrantes | **No** | "Pollar delivers no webhooks today, on any chain." |

**Decision**: Pollar se usa para login, wallets gestionadas, donaciones con `sendPayment` (al
operador) y KYC si hay proveedor. Lo que no cubre:
- **Acciones sobre el programa:** las firma el operador (R0) después de verificar la sesión.
- **Fiat en Perú:** los botones "Yape/Plin (simulado)" y "Tarjeta (simulado)", etiquetados, hacen
  un `deposit` desde el fondo de demo del operador con `Donation.source = simulated` y
  `donor = operador`.
- **Retiro en soles:** "Retirar a Yape/BCP (simulado)" registra un evento offchain. El USDC sí está
  en la wallet del piloto.
- **KYC:** el día 1 se prueba `<KycModal>` con `getKycProviders('PE')`. Si no hay proveedor, se usa
  una verificación simulada que aprueba el admin, etiquetada.
- **Auth del servidor:** el día 1 hay un spike para obtener el access token y validarlo con
  `/v3/tokens/verify`. Si falla: Supabase Auth (email OTP), y la dirección Solana se resuelve en el
  servidor con `GET /v3/users` buscando por email. Nunca se usa la dirección que manda el cliente.

**Riesgos abiertos**: el método del access token, la cobertura de KYC en Perú, el costo en créditos
de Pollar en Test mode.

## R2. Solana: cliente y transacciones

**Decision**: `@solana/kit` 8 con plugin client y transacciones v1, según `solana-dev`. El cliente
del programa se genera con Codama desde el IDL. El servidor arma cada instrucción con el signer del
operador (`OPERATOR_SECRET_KEY`), la **simula** antes de enviarla y la confirma a nivel
`confirmed`. Si `SOLANA_RPC_URL` falla, se usa `SOLANA_RPC_FALLBACK_URL`. Las donaciones reales se
verifican en la cadena con `getTransaction` (mint, `postTokenBalances` con owner = operador, autoridad de origen = la wallet del donante, monto), y solo entonces se hace `deposit`.

**Rationale**: es lo recomendado por la skill. Simular antes de enviar evita gastar fees en
transacciones que el programa va a rechazar.

## R3. Identidad, datos y RLS

**Decision**: todas las escrituras pasan por route handlers que verifican la sesión Pollar y usan
la service role. RLS está activo en todas las tablas: SELECT públicos en las tablas visibles, las
vistas con `GRANT SELECT`, y deny-all documentado en el resto.

**Alternatives considered**: firmar JWT de Supabase personalizados (más piezas); doble login
(respaldo de R1).

## R4. Estado, outbox y sincronización

**Decision**:
- El **programa es la fuente de verdad** de los estados, los plazos y los montos. La tabla
  `missions` de Supabase es un **espejo** que se actualiza leyendo la cuenta `Mission` después de
  cada transacción confirmada, y en cada tick.
- Cada acción que firma el operador se encola en `mission_events` con una `idempotency_key`
  UNIQUE. El processor la envía, y si falla, la consulta antes de reintentarla (`nextAction`, una
  función pura testeada). Si el programa responde que el estado ya cambió, se lee la cuenta y, si
  refleja el cambio, el evento se marca `confirmed`.
- **pg_cron** llama cada minuto (con `pg_net`) a `POST /api/cron/tick`, que hace tres cosas:
  1) sincroniza las misiones activas con `getMultipleAccounts`; 2) envía `crank_expire` y
  `crank_auto_approve` a las misiones vencidas; 3) procesa el outbox.
- **No hay máquina de estados en TypeScript** (constitución IV). La UI calcula etiquetas como
  "pago en proceso" mirando los eventos `pending`.

**Alternatives considered**: duplicar la máquina en TypeScript (dos fuentes de verdad); un indexer
de eventos (Helius webhooks; queda como mejora).

## R5. Mapas, KML, ortomosaico y comparación

**Decision**:
- `react-leaflet` + `leaflet` con `ssr: false`.
- Dibujo con `@geoman-io/leaflet-geoman-free` y hectáreas con `@turf/area`.
- KML con una plantilla escrita a mano.
- Ortomosaico como imagen web (PNG, JPG o WebP) con sus límites, mostrada con `L.imageOverlay`.
  `ponytail:` no se lee GeoTIFF ni se reproyecta UTM; si hace falta, `geotiff` + `proj4`.
- Base satelital de Esri Wayback con fecha conocida.
- Deslizador con `<input type="range">` + `clip-path`.

**Alternatives considered**: MapLibre + terra-draw (más configuración); el plugin side-by-side.

## R6. Alertas oficiales (Firecrawl)

**Decision**: `@mendable/firecrawl-js` en `POST /api/cron/alerts` (pg_cron cada hora), con `scrape`
y extracción JSON por esquema. Cada alerta se ubica en el centroide de su distrito (JSON estático de
ubigeos). "Crear misión aquí" prellena un cuadrado de unas 50 ha. Las alertas guardadas sirven de
respaldo.

## R7. Archivos y límites de subida

**Decision**: Supabase Storage (bucket `deliveries` público de solo lectura). El cliente sube directo
con una URL firmada (Vercel limita el cuerpo a unos 4.5 MB). El servidor calcula el SHA-256 por
streaming, y ese hash es el que se envía en `submit_delivery`. El límite es el del plan de Supabase
(50 MB por archivo en el gratis; se verifica), con un tope de 200 MB por entrega.

## R8. UI, pruebas y deploy

**Decision**:
- UI: Next.js App Router con TypeScript, Tailwind y shadcn/ui, en español. Skills `impeccable`,
  `web-design-guidelines` y `vercel-react-best-practices`.
- Pruebas: **tests del programa** en Rust con LiteSVM (`anchor test` en WSL, con el `Clock`
  adelantado) y **Vitest** off-chain para KML, intents y `nextAction` (constitución VII).
- Deploy: el programa en devnet con `anchor deploy` desde WSL; la web en Vercel (Hobby) + Supabase Cloud con
  pg_cron y pg_net.
- Equivalente en soles: `PEN_PER_USD = 3.75` "aprox." (`ponytail:` tasa fija).
