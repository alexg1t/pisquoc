# PisquOC

**Misiones de dron para la gestión del riesgo de desastres en Perú, pagadas por quien las crea, con bonos de donantes y verificables onchain.**

*Pisqu* significa pájaro en quechua; *OC* viene de onchain. Una comunidad en riesgo, una ONG o cualquier persona publica
una misión de vuelo: un reporte rápido después de un huaico o un mapeo preventivo antes de las lluvias. Los donantes la
financian, un piloto la vuela y entrega imágenes u ortomosaicos, y cobra. **El dinero vive en un depósito en garantía de
un programa en Solana: solo puede ir al piloto asignado o volver a quienes donaron.**

## Cómo funciona

1. **Misión.** Se dibuja el área en el mapa, se elige el tipo (reporte rápido o mapeo con plan de vuelo en KML) y la
   meta. También se puede crear desde una alerta oficial (SENAMHI, INDECI, CENEPRED) que lee Firecrawl.
2. **Donación.** Con la cuenta Pollar (sin cripto, fees patrocinados) o con Yape, Plin o tarjeta, que en esta demo están
   **simulados**. Cada aporte se deposita en la bóveda PDA de la misión (`deposit`).
3. **Vuelo.** Un piloto verificado toma la misión y tiene **12 h** para entregar. El hash de la entrega queda en la
   cuenta de la misión.
4. **Pago.** El creador aprueba y el programa paga al piloto en la misma instrucción. En el mapeo se paga 50 % por las
   imágenes crudas y 50 % por el ortomosaico (48 h desde la aprobación). Si nadie revisa, a las **72 h** cualquiera puede
   ejecutar la auto-aprobación.
5. **Reglas que nadie puede saltarse.** Los vencimientos, la auto-aprobación y los reembolsos proporcionales son
   instrucciones **permissionless** impuestas por el `Clock` de Solana.

## Qué garantiza el programa (y qué no)

| Garantiza | Depende del operador |
|---|---|
| Los fondos solo salen hacia el piloto asignado o hacia el donante registrado (`WrongPilot` / `WrongDonor`) | Que la aprobación del creador sea la real (firma el servidor en su nombre) |
| Los montos: 100 % o 50/50, y el reembolso proporcional a lo retenido | Que el piloto asignado sea quien dice ser (identidad Pollar y KYC) |
| Los plazos reales exactos (7 d / 12 h / 48 h / 72 h); las misiones demo van marcadas | |
| Vencimientos y auto-aprobación ejecutables por cualquiera | |

Las wallets gestionadas de Pollar no firman instrucciones de programas propios. Por eso el servidor actúa como
**operador** después de verificar la sesión del usuario. Mejora futura: quien tenga una wallet externa firma directamente.

## Onchain

- Programa: `pisquoc_escrow` (Anchor 1.0), Program ID `TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw` (**devnet**). Ver
  [`anchor/README.md`](anchor/README.md).
- Contrato: [`specs/001-pisquoc-mvp/contracts/program.md`](specs/001-pisquoc-mvp/contracts/program.md).
- Tests: 11 tests LiteSVM con el reloj adelantado (`cd anchor && anchor build && cargo test`).
- **Verificar un pago:** en la línea de tiempo de una misión, abrir "Verificar en el registro público". El explorer
  muestra la instrucción `approve` con la transferencia de la bóveda a la cuenta del piloto. La cuenta `Mission` muestra
  `funded`, `paid`, `pilot` y los hashes.

## Qué es simulado y por qué

| Pieza | Estado | Motivo |
|---|---|---|
| Yape / Plin / tarjeta | Simulado (`Donation.source = Simulated` onchain), solo con `DEMO_FIAT_SIMULATED` | Pollar no tiene rampas PEN todavía |
| Retiro a soles (Yape/BCP) | Simulado (evento offchain), solo con `DEMO_FIAT_SIMULATED` | Pollar no tiene corredor PEN |
| KYC | Pollar `<KycModal>` si hay proveedor para PE; si no, aprobación simulada por un admin | Cobertura de Perú no confirmada |
| Login de demo | Usuarios demo sin Pollar (solo con `DEMO_MODE` + `DEMO_LOGIN`) | Respaldo si Pollar falla en vivo |

## Stack

Next.js 16 (App Router) en Vercel · Supabase (Postgres + RLS, Storage, pg_cron + pg_net) · Pollar (login, wallets,
`sendPayment`) · Solana devnet con `@solana/kit` y cliente Codama · Leaflet + Geoman · Firecrawl · shadcn/ui.

## Correr localmente

```bash
cp .env.example .env.local          # completar Supabase, Pollar, operador, Firecrawl y secretos
npm install
npm test                            # Vitest (lógica off-chain)
npm run dev
```

**Programa** (en WSL, `/mnt/d/hacksol/anchor`): `anchor build && cargo test`, luego
`solana program deploy target/deploy/pisquoc_escrow.so --program-id target/deploy/pisquoc_escrow-keypair.json --url devnet`.

**Operador y config** (en WSL):

```bash
npx tsx scripts/create-operator.mts ~/.config/solana/id.json            # imprime OPERATOR_SECRET_KEY una vez
npx tsx scripts/initialize-config.mts ~/.config/solana/id.json <OPERATOR_ADDRESS>
OPERATOR_SECRET_KEY=... npx tsx scripts/smoke-devnet.mts                 # requiere USDC devnet en el operador
```

El operador necesita USDC de devnet (faucet de Circle, mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`) para el
fondo de demo.

**Roles:** al entrar por primera vez cada usuario elige "Creo misiones" (crea, paga el vuelo y revisa) o "Vuelo y dono"
(toma misiones y suma bonos). El creador paga el vuelo completo al publicar; las donaciones son un bono para el piloto.
Si nadie toma la misión en 7 días, falla y todo se devuelve solo (al creador de inmediato, a cada donante tras 72 h si no
reasignó). Ver `docs/superpowers/specs/2026-11-27-roles-y-financiamiento-design.md`.

**Demo:** `DEMO_DURATIONS` son seis valores en segundos: `pago,vuelo,orto,revisión,toma,reclamo` (por defecto
`300,120,180,120,600,120`). El pago simulado del creador y los bonos simulados salen del fondo de USDC del operador.

**Supabase:** aplicar `supabase/migrations/*.sql` (`supabase db push` o el editor SQL). Los jobs de pg_cron no hacen
nada hasta que Vault tenga `app_url` y `cron_secret`: cargarlos con `npx tsx scripts/set-cron-config.mts <url de la app>`
(usa la service role y `CRON_SECRET` de `.env.local`).

## Deploy en Vercel

1. `npx vercel link` y luego `npx vercel env add` para cada variable de `.env.example`. Las `NEXT_PUBLIC_*` también hacen
   falta en el build.
2. `npx vercel --prod`.
3. `npx tsx scripts/set-cron-config.mts https://<url de producción>`. `CRON_SECRET` debe ser el mismo en Vercel. pg_cron
   llama cada minuto a `/api/cron/tick` y cada hora a `/api/cron/alerts`.

## Pruebas con cuentas reales (producción actual)

En Vercel `DEMO_LOGIN`, `NEXT_PUBLIC_DEMO_LOGIN` y `DEMO_FIAT_SIMULATED` están en `false`: no hay usuarios demo ni pagos
simulados. Cada tester entra con "Iniciar sesión" (email o Google). Pollar usa una clave `pub_test`, así que la wallet
es real pero en devnet.

1. Cargar la wallet: USDC de prueba en [faucet.circle.com](https://faucet.circle.com) (red Solana Devnet) y SOL para la
   comisión en [faucet.solana.com](https://faucet.solana.com). Pollar no paga comisiones en Solana: la app de Pollar solo
   tiene una wallet de Stellar.
2. El admin es quien esté en `ADMIN_POLLAR_IDS` (el `pollar_user_id` de `profiles`). Aprueba KYC y licencias.
3. Se necesitan al menos tres cuentas: una creadora, una que vuela y una que suma el bono.

## Guion de la demo (≈ 5 min)

Requiere `DEMO_LOGIN=true` y `DEMO_FIAT_SIMULATED=true`.


1. Mapa con una alerta oficial: "Crear misión aquí" prellena la misión de mapeo.
2. Entrar como **Admin demo**, "Cargar demo" y abrir una misión demo: Rosa ya pagó el vuelo y Lucía sumó un bono
   (plazos de minutos).
3. Entrar como **Lucía** y sumar otro bono. Entrar como **Diego**, tomar la misión, descargar el KML y subir las crudas.
4. Entrar como **Rosa (creadora)** y aprobar: el 50 % sale de la bóveda y aparece en el explorer.
5. Diego sube el ortomosaico real y aparece el deslizador satélite vs. dron con las fechas. Rosa aprueba y se paga el
   otro 50 %.
6. Una misión sin revisión: a los 2 minutos se auto-aprueba sola (o con `npx tsx scripts/crank.mts <id> <wallet>`).
7. Cierre: municipalidades y ONGs como clientes (fase 2), firma directa con wallets externas y mainnet.

Diseño, especificación y plan: [`specs/001-pisquoc-mvp/`](specs/001-pisquoc-mvp/) · Constitución:
[`.specify/memory/constitution.md`](.specify/memory/constitution.md).
