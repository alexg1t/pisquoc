# PisquOC

**Misiones de dron para la gestión del riesgo de desastres en Perú: las paga quien las crea, con bonos de donantes y
verificables onchain.**

[App en vivo](https://pisquoc.vercel.app) (devnet) · [Programa en Solana Explorer](https://explorer.solana.com/address/TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw?cluster=devnet) ·
[Read in English](README.md)

*Pisqu* significa pájaro en quechua; *OC* viene de onchain. Una comunidad en riesgo, una municipalidad o una ONG publica
una misión de dron: un reporte rápido después de un huaico o un mapeo preventivo antes de las lluvias. Quien la crea
paga el vuelo completo por adelantado, otros miembros pueden sumar un bono para el piloto, un piloto la vuela, entrega
imágenes u ortomosaicos, y cobra. **El dinero vive en un depósito en garantía de un programa en Solana: solo puede ir al
piloto asignado o volver a quien lo puso.**

## Cómo funciona

1. **Misión.** El creador dibuja el área en un mapa limitado a Perú, o parte de una alerta oficial (SENAMHI, INDECI,
   CENEPRED, leída con Firecrawl) que la prellena. Elige el tipo (reporte rápido o mapeo con altura y traslapes) y el
   pago al piloto. Además puede:
   - **limitar los drones permitidos** (DJI Air 2S, Matrice 4E, Matrice 350 RTK + P1) cuando su equipo necesita cierta
     calidad de imagen. Cada modelo muestra su resolución aproximada (cm/px) a la altura de la misión;
   - **sugerir hasta 3 puntos de despegue seguros**, con una nota y un enlace "Cómo llegar". El piloto decide.
2. **Pago.** El creador paga el vuelo completo con su cuenta de Pollar (login con email o Google, wallet de Solana
   integrada, USDC de devnet). El servidor verifica la transferencia en la cadena y la deposita en la bóveda PDA de la
   misión (`deposit`). Otros miembros pueden sumar bonos de la misma forma.
3. **Vuelo.** Un piloto con identidad verificada, y con un dron permitido si la misión lo exige, toma la misión y tiene
   **12 h** para entregar. El plan de vuelo depende de su dron: el polígono en KML para DJI Pilot 2 (Matrice), o una
   cuadrícula en CSV para Litchi calculada con la cámara del Air 2S, la altura y los traslapes. El hash de la entrega
   queda en la cuenta de la misión.
4. **Pago al piloto.** El creador aprueba y el programa paga al piloto en la misma instrucción. En el mapeo se paga
   50 % por las imágenes crudas y 50 % por el ortomosaico, que luego aparece en un deslizador satélite vs. dron. Si
   nadie revisa en **72 h**, cualquiera puede ejecutar la auto-aprobación.
5. **Reglas que nadie puede saltarse.** Los vencimientos, la auto-aprobación y los reembolsos proporcionales son
   instrucciones **permissionless** impuestas por el `Clock` de Solana. Si nadie toma la misión en 7 días, falla: al
   creador se le devuelve su pago de inmediato, y cada donante puede pasar su bono a una misión cercana o se le devuelve
   solo a las 72 h.

Toda la interfaz está en español y en inglés (selector ES | EN en la cabecera).

## Qué garantiza el programa (y qué no)

| Garantizado onchain | Depende del operador |
|---|---|
| Los fondos solo salen hacia el piloto asignado o hacia el donante registrado (`WrongPilot` / `WrongDonor`) | Que la aprobación del creador sea la real (firma el servidor en su nombre) |
| Los montos: 100 % o 50/50, y el reembolso proporcional a lo retenido | Que el piloto asignado sea quien dice ser (identidad Pollar y KYC) |
| Los plazos reales exactos (7 d / 12 h / 48 h / 72 h); las misiones demo van marcadas | Que el piloto tenga de verdad el dron que declaró |
| Vencimientos y auto-aprobación ejecutables por cualquiera | |

Las wallets gestionadas de Pollar no firman instrucciones de programas propios. Por eso el servidor actúa como
**operador** después de verificar la sesión del usuario. Mejora futura: quien tenga una wallet externa firma directamente.

## Onchain

- Programa `pisquoc_escrow` (Anchor 1.0), Program ID `TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw` (**devnet**). Ver
  [`anchor/README.md`](anchor/README.md) y el contrato en
  [`specs/001-pisquoc-mvp/contracts/program.md`](specs/001-pisquoc-mvp/contracts/program.md).
- 11 tests LiteSVM con el reloj adelantado (`cd anchor && anchor build && cargo test`), y Vitest para la lógica
  off-chain (`npm test`).
- **Verificar un pago:** en la línea de tiempo de una misión, abrir "Verificar en el registro público". El explorer
  muestra la instrucción `approve` moviendo USDC de la bóveda al piloto. La cuenta `Mission` muestra `funded`, `paid`,
  `pilot` y los hashes de las entregas.

## Qué es simulado y por qué

| Pieza | Estado | Motivo |
|---|---|---|
| Verificación de identidad (KYC) | La aprueba un admin (marcada como "simulada"); el `<KycModal>` de Pollar está conectado para cuando haya proveedor en Perú | Cobertura de KYC de Pollar en Perú no confirmada |
| Yape / Plin / tarjeta, retiro a soles | Apagados en producción. Con el flag `DEMO_FIAT_SIMULATED`: salen del fondo del operador y quedan como `Donation.source = Simulated` | Pollar no tiene rampas PEN todavía |
| Usuarios demo sin login | Apagados en producción. Con `DEMO_MODE` + `DEMO_LOGIN`, como respaldo si Pollar falla en vivo | — |

Todo lo demás corre en producción con cuentas reales de Pollar y transacciones reales en Solana devnet.

## Guion de la demo (≈ 5 min, cuentas reales)

**Antes de presentar**
- Tres cuentas de Pollar: una **creadora** (también admin, en `ADMIN_POLLAR_IDS`), una **piloto** y una **donante**.
- Cada wallet necesita USDC de devnet de [faucet.circle.com](https://faucet.circle.com) (Solana Devnet) y un poco de SOL
  para las comisiones de [faucet.solana.com](https://faucet.solana.com). Pollar no paga las comisiones en Solana para
  esta app.
- La piloto solicita la verificación de identidad en Mi panel y el admin la aprueba en Admin. La piloto también agrega
  sus drones en Mi panel.
- Preparar una misión en cada estado, marcando **Misión demo** (solo admin) para que los plazos sean de minutos y no de
  días: una disponible, una en revisión y una pagada. Grabar un video de respaldo del flujo completo.

**En vivo**
1. **Mapa.** El mapa se queda en Perú y muestra las alertas oficiales. Cambiar ES | EN.
2. **Crear.** Como creadora, abrir una alerta y elegir "Crear misión aquí": sale prellenada. Elegir Mapeo, limitar
   drones y mostrar los cm/px de cada modelo, marcar dos puntos de despegue, marcar Misión demo y pagar con la cuenta
   de Pollar. La línea de tiempo enlaza al `deposit` en el explorer.
3. **Bono.** Como donante, sumar un bono: va a la misma bóveda.
4. **Tomar.** Como piloto, tomar la misión eligiendo el dron y descargar el plan (CSV de Litchi para el Air 2S, KML
   para DJI Pilot 2). Los puntos de despegue tienen "Cómo llegar".
5. **Entregar y cobrar.** La piloto sube las imágenes crudas; la creadora aprueba y el 50 % sale de la bóveda. Mostrarlo
   en el explorer y en "Mi saldo".
6. **Ortomosaico.** La piloto sube el ortomosaico con sus límites y fecha: aparece el deslizador satélite vs. dron. La
   creadora aprueba y se paga el otro 50 %.
7. **Reglas que nadie puede saltarse.** Una misión demo sin revisión se auto-aprueba en minutos (o cualquiera ejecuta
   `npx tsx scripts/crank.mts <id de la misión> <wallet.json>`).
8. **Cierre.** Municipalidades y ONGs como clientes, firma directa con wallets externas y mainnet.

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

El operador paga las comisiones de las instrucciones del programa y necesita SOL de devnet.

**Supabase:** aplicar `supabase/migrations/*.sql` (`supabase db push` o el editor SQL), o `supabase/setup.sql` de una
vez. Los jobs de pg_cron no hacen nada hasta que Vault tenga `app_url` y `cron_secret`: cargarlos con
`npx tsx scripts/set-cron-config.mts <url de la app>` (usa la service role y `CRON_SECRET` de `.env.local`).

**Flags:** `DEMO_MODE` habilita las misiones demo con plazos cortos; `DEMO_DURATIONS` son seis valores en segundos:
`pago,vuelo,orto,revisión,toma,reclamo` (por defecto `300,120,180,120,600,120`). `DEMO_LOGIN` / `NEXT_PUBLIC_DEMO_LOGIN`
y `DEMO_FIAT_SIMULATED` / `NEXT_PUBLIC_DEMO_FIAT_SIMULATED` encienden las piezas simuladas de arriba.

## Deploy en Vercel

1. `npx vercel link` y luego `npx vercel env add` para cada variable de `.env.example`. Las `NEXT_PUBLIC_*` también
   hacen falta en el build.
2. `npx vercel --prod`.
3. `npx tsx scripts/set-cron-config.mts https://<url de producción>`. `CRON_SECRET` debe ser el mismo en Vercel. pg_cron
   llama cada minuto a `/api/cron/tick` y cada hora a `/api/cron/alerts`.

Diseños: [`docs/superpowers/specs/`](docs/superpowers/specs/) · Especificación, plan y tareas:
[`specs/001-pisquoc-mvp/`](specs/001-pisquoc-mvp/) · Constitución: [`.specify/memory/constitution.md`](.specify/memory/constitution.md).
