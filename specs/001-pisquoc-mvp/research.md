# Research: PisquOC MVP

Fecha: 2026-11-27. Fuentes: documentación de Pollar (docs.pollar.xyz, Server API v3,
github.com/pollar-xyz/pollar), skill `solana-dev` (v2.8.0) y el diseño aprobado.

## R1. Qué cubre Pollar en Solana (hallazgo crítico)

Lo que confirma la documentación de Pollar (Test mode = Solana **devnet**):

| Necesidad | ¿Pollar la cubre? | Detalle |
|---|---|---|
| Login sin cripto con wallet Solana gestionada | **Sí** | `pollar.login({ provider: 'google' \| 'email' })`. "Email, Google or GitHub gives the user a Pollar-managed Solana wallet at sign-in". |
| Enviar USDC con fee patrocinado | **Sí** | `pollar.sendPayment({ chain: 'SOLANA', destination, amount, mint })`, con `amount` en unidades base (USDC tiene 6 decimales). Requiere marcar el token con "sponsor transfers" en el dashboard y que la wallet GAS tenga SOL. Devuelve la firma en `hash`. |
| Verificar en el servidor al usuario logueado | **Parcial** | `POST https://server.api.pollar.xyz/v3/tokens/verify` con `x-pollar-api-key: sec_...` devuelve `{ userId, wallet, ... }`. No se documenta qué método del SDK entrega el access token (los tokens son DPoP-bound). |
| Rampa fiat en Perú (tarjeta, Yape o Plin a USDC) | **No** | No hay proveedor para PEN. Los proveedores live cubren BRL, COP, MXN y BOB. "No ramp provider settles natively on Solana." |
| Retiro de USDC a soles | **No** | No hay corredor PEN. |
| Tesorería del lado servidor que envía USDC | **No documentado** | La Server API no tiene endpoint para enviar SPL desde una wallet de la app. La wallet GAS solo paga fees. |
| Memo (SPL Memo) o instrucciones arbitrarias | **No** | La matriz de cadenas dice "Memo: Solana n/a". No hay `buildTx` para Solana. |
| KYC | **Parcial** | `getKycProviders(country)`, `startKyc()` y `<KycModal>`. El único proveedor documentado es "tu propia cuenta de Didit". No se confirma cobertura para Perú ni un mock en Test mode. |
| Webhooks de pagos entrantes | **No** | "Pollar delivers no webhooks today, on any chain." |

**Decision**: Pollar se usa para lo que sí cubre en Solana: login, wallet gestionada del donante y
del piloto, donaciones con `sendPayment` y fee patrocinado, y KYC si hay proveedor. Lo que no cubre
se resuelve así:

- **Tesorería y memos:** la tesorería es una wallet Solana propia de la plataforma. Su clave secreta
  vive solo en las variables de entorno del servidor. Firma los pagos a pilotos y todos los memos
  con `@solana/kit`, y paga sus propios fees (SOL de devnet por airdrop). El piloto recibe el USDC
  en su dirección Pollar, así que no tiene que hacer nada cripto.
- **Fiat en Perú:** hay un botón "Pagar con Yape/Plin (simulado)", etiquetado como simulación en la
  UI. La tesorería acredita la donación desde un fondo de demo prefinanciado y escribe un memo con
  `"fiat": "simulado"`. Así se cumple el respaldo previsto en el Assumption del spec y en la
  constitución.
- **Retiro en soles:** la pantalla "Retirar a Yape/BCP (simulado)" registra el evento sin mover
  fiat real. El USDC sí está en la wallet del piloto y se ve en el explorer.
- **KYC:** el día 1 se prueba `<KycModal>` con `getKycProviders('PE')`. Si no hay proveedor
  disponible, se usa una verificación simulada que aprueba el admin (campo `kyc_status` en la DB),
  etiquetada en la UI.
- **Auth del servidor:** el día 1 se hace un spike de 1 h para obtener el access token del SDK y
  validarlo con `/v3/tokens/verify`. Si el spike falla, se usa Supabase Auth (email OTP) como
  identidad, y Pollar queda solo como wallet. En ningún caso el servidor confía en un userId o una
  dirección que mande el cliente sin verificar.

**Rationale**: con esto el flujo queda de punta a punta y la parte onchain es real en devnet
(donación, pago y memos verificables). Pollar se usa en todo lo que soporta, y lo que no existe se
simula de forma explícita. Coincide con el enfoque A del diseño.

**Alternatives considered**: (1) Kora como paymaster y Keychain para firmar en servidor (según
`solana-dev`): es más infraestructura para devnet y queda como mejora. (2) Esperar a que Pollar
agregue Perú: no cabe en 3 días. (3) Que la tesorería sea un usuario Pollar que firma con
`sendPayment`: requiere sesión interactiva y no funciona desde un cron.

**Riesgos abiertos**: el método para obtener el access token, la cobertura de KYC en Perú y el costo
en créditos de Pollar en Test mode ("Test mode charges the same prices as Live"). El tope de gasto
y las recargas se hacen con USDC de prueba de Circle.

## R2. Solana: SDK, memos y pagos

**Decision**: `@solana/kit` 8 con plugin client (`createClient().use(signer(...)).use(solanaRpc(...))`)
y transacciones v1, según `solana-dev`. Programas: `@solana-program/memo` y `@solana-program/token`.

- Pago a piloto: **una sola transacción atómica** con `createAssociatedTokenIdempotent` (la
  tesorería paga el rent) + `transferChecked` de USDC (mint de devnet
  `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`, 6 decimales) + `memo` con el JSON del evento.
- Donación real: el donante firma con Pollar (`sendPayment` a la ATA o dirección de la tesorería).
  El servidor recibe la firma, **verifica la transacción en la cadena** (`getTransaction`: mint,
  destino, monto y estado confirmado) y luego escribe el memo `donacion` desde la tesorería, con la
  firma de la transferencia dentro. Nunca se confía en el monto que manda el cliente.
- Confirmación: nivel `confirmed` para la UI.
- RPC: devnet público. Si da rate-limit, Helius gratis (`SOLANA_RPC_URL` en env).

**Rationale**: es lo que recomienda la skill oficial. Juntar transferencia y memo en una
transacción hace que el pago y su prueba no se separen.

**Alternatives considered**: web3.js v3 (es el destino de migración, no lo recomendado para código
nuevo); Kora (mejora futura).

## R3. Identidad, datos y RLS

**Decision**: no se usa Supabase Auth en el camino principal. El cliente lee los datos públicos con
la anon key y RLS (SELECT públicos). **Todas las escrituras** pasan por route handlers de Next.js
que verifican la sesión Pollar (R1) y usan la service role. RLS está activo en todas las tablas: solo
políticas SELECT para las tablas públicas, y ninguna política de escritura para anon o
authenticated.

**Rationale**: no hay que vincular dos sistemas de login ni firmar JWT de Supabase personalizados.
La lógica de seguridad vive en un solo lugar, el servidor (constitución V).

**Alternatives considered**: firmar un JWT de Supabase a partir de la identidad Pollar (más piezas);
Supabase Auth + Pollar (doble login, se reserva como respaldo de R1).

## R4. Máquina de estados, plazos e idempotencia

**Decision**:
- La máquina de estados es **una función pura en TypeScript**:
  `transition(mission, event, now) → { next, effects[] }`. Es la única fuente de verdad, se prueba
  con Vitest y la usan tanto las acciones de los usuarios como el cron.
- Persistencia con **compare-and-set**: `UPDATE missions SET ... WHERE id = $1 AND status = $esperado`.
  Si actualiza 0 filas, alguien ganó la carrera (por ejemplo, dos pilotos tomando la misma misión).
- Cada efecto de dinero o de memo se inserta en `mission_events` con una `idempotency_key` **única**
  (por ejemplo `payout:<mission>:<part>`). El constraint de la DB impide que se duplique.
- **pg_cron** corre cada minuto y, con `pg_net`, llama a `POST /api/cron/tick` (con un header
  secreto). Esa ruta aplica los eventos de vencimiento a las misiones con plazo vencido y procesa
  los eventos `pending` (envío onchain). Esto cumple la constitución VI: el reloj vive en Supabase y
  no depende de que haya alguien conectado.
- Un evento `pending` que ya tiene `transfer_signature` se consulta en la cadena antes de
  reintentarse, para no pagar dos veces si el envío salió pero no se confirmó.

**Rationale**: la lógica está en un solo lenguaje y es fácil de testear. La garantía contra
duplicados la da la DB, no el código.

**Alternatives considered**: funciones plpgsql para todo (difíciles de testear y de mantener para un
builder solo); Edge Functions (otro runtime más). El diseño mencionaba Edge Functions para
Firecrawl, pero se reemplazan por un route handler llamado desde pg_cron, así hay un solo runtime.

## R5. Mapas, KML, ortomosaico y comparación

**Decision**:
- `react-leaflet` + `leaflet`, cargado con `next/dynamic` y `ssr: false`.
- Dibujo de polígonos: `@geoman-io/leaflet-geoman-free`.
- Hectáreas: `@turf/area`.
- KML: **plantilla de texto escrita a mano** (un polígono por archivo, unas 15 líneas). No se agrega
  una dependencia.
- Ortomosaico: el piloto sube una **imagen web** (PNG, JPG o WebP) y sus límites (norte, sur, este,
  oeste). Por defecto se rellenan con el bbox del polígono de la misión y se pueden editar. Se
  muestra con `L.imageOverlay`.
  `ponytail:` no se lee GeoTIFF ni se reproyecta UTM. Si hace falta, se agrega `geotiff` + `proj4`.
- Base satelital: teselas de Esri World Imagery, usando una versión de **Esri Wayback** con fecha de
  captura conocida, para poder mostrar esa fecha en el deslizador (se verifica la URL de la
  versión al implementar).
- Deslizador: un `<input type="range">` que aplica `clip-path` al panel del overlay. No se agrega un
  plugin.

**Rationale**: es lo mínimo que cubre FR-006 a FR-008 y FR-023. Leaflet maneja overlays raster de
forma simple.

**Alternatives considered**: MapLibre + terra-draw + maplibre-gl-compare (más potente, pero exige
más configuración de estilos y teselas); el plugin leaflet-side-by-side (no es necesario).

## R6. Alertas oficiales (Firecrawl)

**Decision**: `@mendable/firecrawl-js` en `POST /api/cron/alerts`, que pg_cron llama cada hora. Se
usa `scrape` con extracción JSON guiada por un esquema (`peligro`, `zona` con departamento, provincia
y distrito, `fecha` y `url`). Las alertas se ubican en el **centroide del distrito** usando una tabla
estática de ubigeos de Perú con lat/lng (un JSON en el repo). "Crear misión aquí" prellena un
polígono cuadrado de unas 50 ha alrededor del centroide. Si la zona no se reconoce, la alerta sale en
la lista sin punto en el mapa (caso borde del spec). Las alertas guardadas quedan como respaldo
(FR-032).

**Rationale**: con puntos por centroide basta para la demo, y evita cargar los polígonos de todos los
distritos.

**Alternatives considered**: GeoJSON completo de distritos (pesado); geocodificación externa (otra
dependencia en vivo).

## R7. Archivos y límites de subida

**Decision**: Supabase Storage con un bucket público de solo lectura `deliveries`. El cliente sube
**directo a Storage** con una URL firmada que genera el servidor (`createSignedUploadUrl`), porque
Vercel limita el cuerpo de una función a unos 4.5 MB. Al enviar la entrega, el servidor descarga
cada archivo y calcula su **SHA-256**. La huella que vale es la del servidor. El límite por archivo
es el del plan de Supabase (50 MB en el plan gratis; se verifica al crear el proyecto) y se valida
también en el cliente antes de subir (FR-021).

**Rationale**: evita el límite de Vercel, y la huella registrada corresponde a lo que realmente
quedó guardado.

## R8. UI, pruebas y deploy

**Decision**:
- UI: Next.js App Router con TypeScript, Tailwind y shadcn/ui. Textos en español. Guías de las
  skills `impeccable`, `web-design-guidelines` y `vercel-react-best-practices`.
- Pruebas: **Vitest** solo para lógica pura: máquina de estados, cálculo 50/50, plazos,
  idempotencia (con la key), plantilla KML y formato del memo (constitución VII).
- Deploy: Vercel (Hobby) + Supabase Cloud. pg_cron y pg_net se activan como extensiones de
  Supabase.
- Equivalente en soles: una constante `PEN_PER_USD = 3.75`, mostrada como "aprox."
  `ponytail:` tasa fija; si hace falta, se lee una API de tipo de cambio.

**Rationale**: stack decidido por el usuario y mínimo para cumplir el spec.
