# Roles y financiamiento por el creador: diseño

Fecha: 2026-11-27. Rama: `001-pisquoc-mvp`. Cambia partes de `docs/superpowers/specs/2026-11-27-drones-grd-design.md`
y de `specs/001-pisquoc-mvp/spec.md` (US1, US4, US6).

## Intención

Simplificar PisquOC en dos puntos:

1. **Dos tipos de usuario.** Hoy la app separa donante y piloto solo en el menú ("Soy piloto", "Mi cuenta") y en los
   usuarios de demo. Un piloto también puede querer donar. Queda así: el **creador** de misiones y el **miembro**, que
   vuela y dona desde un solo panel.
2. **El creador paga el total al crear la misión.** Una misión no debe esperar a que lleguen donaciones para poder
   volarse. Las donaciones pasan a ser un **bono para el piloto**, encima del pago base.

## Objetivos

- Una misión queda "disponible" en cuanto el creador paga, sin fase de recaudación.
- Las donaciones suman al pago del piloto, sin tope, mientras la misión está activa.
- Ningún USDC queda bloqueado: si nadie toma la misión en 7 días, o la misión falla, todo vuelve al creador y a los
  donantes, aunque nadie lo reclame.
- Cada dólar sigue siendo trazable hasta el vuelo que pagó.

## No objetivos

- Cambiar las entregas, la revisión o los plazos de vuelo, ortomosaico y revisión.
- Pantalla para cambiar de rol. Lo cambia un admin.
- Verificar a los creadores (como organización). Hoy crear misiones no exige KYC y sigue igual.
- Que el creador suba el pago base después de crear la misión.
- Mainnet.

## Antiobjetivos (sería un fracaso aunque funcione)

- Cualquier camino en que el USDC quede en la bóveda de una misión o en la wallet del operador sin una salida automática.
- Que un donante no entienda si su dinero paga el vuelo o es un bono.
- Que un piloto pueda pagarse un bono a sí mismo.

## Restricciones

- Solo devnet. Programa `TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw`, upgradeable. La autoridad de upgrade es la
  wallet admin de la CLI en WSL (`~/.config/solana/id.json`). La toolchain (`anchor`, `solana`) está en WSL, no en Windows.
- Hoy no existe ninguna cuenta `Mission` en la cadena (solo `Config`). Cambiar el tamaño de `Mission` no rompe nada.
  Después del primer uso real esto deja de ser gratis.
- El operador tiene 0.5 SOL y 20 USDC de devnet. En la demo el pago simulado del creador sale de ese fondo: los montos de
  demo deben ser chicos o hay que recargar con el faucet de Circle antes.
- La base de datos es un espejo de la cadena: estado, montos y plazos los escribe solo `lib/solana/sync.ts`.

## Enfoques considerados

1. **Actualizar el programa en el mismo ID y adaptar la app (elegido).** Cambia `deposit`, `crank_expire`, `reassign`
   y la cuenta `Mission`; la app agrega roles y el pago del creador. Conserva `Config`, el operador y las direcciones.
2. **Sin tocar el programa.** Descartado: `deposit` solo acepta fondos en `Funding` y nunca más que lo que falta para la
   meta. No hay forma de recibir bonos.
3. **Programa nuevo con otro ID.** Descartado: obliga a inicializar `Config` de nuevo y a cambiar variables en Vercel,
   sin ventaja frente al upgrade.

## Decisiones del usuario

- Las donaciones son **bono para el piloto** (opción A).
- Roles como **cuenta aparte**: se elige al entrar por primera vez. Un creador no vuela ni dona.
- **Plazo para tomar la misión: 7 días.** Si vence sin piloto, la misión falla.
- **Lo que no se reclame vuelve solo** al creador y a los donantes.

## Diseño

### Roles

- `profiles.role`: enum `user_role` (`creator`, `member`), `NULL` mientras no eligió.
- Al iniciar sesión con `role IS NULL`, la app muestra una pantalla para elegir: "Creo misiones" o "Vuelo y dono".
  `PUT /api/profile/role` lo guarda **solo si todavía es NULL**. Después solo un admin lo cambia
  (`/api/admin/profiles/[id]` acepta `role`).
- Reglas en la API (el servidor decide, nunca el cliente):
  - Crear misión: `role = 'creator'` o `is_admin` (el admin demo crea misiones demo).
  - Tomar, entregar, donar y reasignar: `role = 'member'`.
  - Revisar: sigue siendo solo el creador de esa misión.
  - Un miembro no puede donar a la misión que está volando (también lo exige el programa).
- Menú:
  - Creador: Mapa · Crear misión · Mi panel (mis misiones, entregas por revisar, devoluciones).
  - Miembro: Mapa · Mi panel con pestañas **Pilotar** (identidad, licencia, disponibles, mis vuelos, cobros) y **Donar**
    (mis donaciones, feed, seguidas). `/pilot` redirige a `/me?tab=pilotar`.
  - Admin suma "Admin", como hoy.
- Demo: Admin, "Rosa · creadora" (`creator`), "Diego · vuela y dona" y "Lucía · vuela y dona" (`member`). Hacen falta dos
  miembros para que uno vuele y otro done en la misma misión.

### Programa (`anchor/programs/pisquoc_escrow/src/lib.rs`)

Estados posibles para bonos ("abiertos"): `Available`, `InFlight`, `InReview`, `ProcessingOrtho`, `InReviewOrtho`.

- **`Mission`**: agregar `take_deadline: i64` y `take_secs: i64`. `goal` pasa a significar **pago base**.
- **`Durations`**: agregar `take`. Estándar `TAKE_SECS = 604_800` (7 días). `FUNDING_SECS` pasa a ser la ventana para
  que llegue el pago del creador: **3_600 (1 h)** (decisión mía: el pago va en el mismo formulario, 1 h sobra).
  Demo: mínimo `DEMO_MIN_SECS` como hoy.
- **`deposit`**:
  - En `Funding`: exige `amount == goal` y `now < funding_deadline`. Pasa a `Available` y fija
    `take_deadline = now + take_secs`. (Que quien paga sea el creador lo controla la API: el pago simulado usa al operador
    como `donor`, así que el programa no puede exigir `donor == creator`.)
  - En un estado abierto: cualquier `amount > 0`, sin tope, exige `donor != pilot` (error nuevo `PilotCannotDonate`).
    No cambia el estado.
  - En cualquier otro estado: `InvalidState`. `Source::Reassigned` sigue prohibido aquí.
  - Se elimina `ExceedsRemaining` de `deposit`.
- **Cada vez que la misión vuelve a `Available`** (vencimiento de vuelo en `crank_expire`, segundo rechazo en `reject`),
  `take_deadline = now + take_secs`: el plazo de 7 días vuelve a correr completo.
- **`crank_expire`**: nuevo caso `Available if now >= take_deadline` → `FundingFailed`. Se reutiliza ese estado para
  que `refund` y `reassign` funcionen sin cambios. La UI lo muestra según el caso (ver Interfaz).
- **`reassign`**: el destino debe estar en un estado abierto (antes: `Funding`), sin tope (`ExceedsRemaining` sale), y
  no cambia su estado. La nueva `Donation` queda con `source = Reassigned` y el mismo donante.
- **`refund`**, **`pay_pilot`**: sin cambios. El pago al piloto ya es todo lo retenido (base + bonos); en mapeo la mitad
  se calcula al aprobar las crudas y los bonos posteriores van al ortomosaico.
- `MissionCreated` y los eventos que cambian: incluir lo nuevo que haga falta para el espejo (al menos `take_deadline`).

### Base de datos (migración `0007`)

- `create type user_role as enum ('creator','member')`; `profiles.role user_role` (nullable).
- `missions.take_deadline timestamptz` (espejo) y `missions.failed_at timestamptz` (lo fija `sync.ts` la primera vez que
  ve `funding_failed` o `partial`).
- `mission_balances`: agregar `base_usdc = least(funded, goal)` y `bonus_usdc = greatest(funded - goal, 0)`.
- `goal_usdc` conserva su nombre en la base; en la UI se llama "pago base".
- Grants: la migración 0005 ya da permisos por defecto a `service_role`; revisar que `anon` pueda leer lo nuevo de las
  vistas.

### API y outbox

- **Crear misión** (`POST /api/missions`): exige rol creador. Crea la misión onchain como hoy y devuelve además una
  intención de pago del creador por exactamente `goal`. El formulario paga en el mismo paso, con Pollar o con el pago
  simulado de la demo (`DEMO_FIAT_SIMULATED`), usando el flujo de donaciones existente con `actor_id = creador`.
  La UI muestra "esperando el pago" hasta que el depósito se confirma.
- **Intención de donación** (`/donations/intent`): exige `role = 'member'`, que no sea el piloto asignado y que la misión
  esté en un estado abierto. Para la misión en `funding`, solo el creador y por `goal` exacto. Ya no hay tope por
  "lo que falta".
- **Depósito fallido** (`/donations`): si el depósito no entra (la misión pasó a `paid`, `partial` o `funding_failed`
  entre la intención y el depósito), se devuelve todo lo transferido al operador con el `excess_transfer` existente.
  `left` deja de calcularse con `remaining()`.
- **Reasignar** (`/donations/[eventId]/settle`): destino en estado abierto, a 50 km o menos como hoy, sin tope. El
  creador no reasigna: su parte vuelve sola.
- **Devoluciones automáticas** (en `/api/cron/tick`, después de `syncMissions`): para cada misión con `failed_at`:
  - la donación del creador: encolar `refund` de inmediato;
  - cada otra donación confirmada sin `refund` ni `reassign`: encolar `refund` cuando
    `now >= failed_at + CLAIM_SECS`. `CLAIM_SECS` = 72 h estándar; en demo, un sexto valor de `DEMO_DURATIONS`
    (decisión mía; valor por defecto 120 s).
  - Idempotencia con las claves existentes de reembolso: el donante que eligió a tiempo y el tick nunca generan dos
    reembolsos de la misma donación.
  - Las donaciones simuladas vuelven al fondo del operador, como hoy.
- **Vencimiento de toma**: el tick encola `crank_expire` cuando `status = 'available'` y `take_deadline <= now`, igual que
  con los otros plazos.
- `DEMO_DURATIONS`: pasa a `funding,flight,ortho,review,take,claim` (por defecto `300,120,180,120,600,120`).
  `lib/env.ts` y `STANDARD_DURATIONS` se actualizan.

### Interfaz

- **Crear misión**: el campo "Meta" pasa a "Pago al piloto (USD)" y el botón final es "Crear y pagar". Texto: "Pagas el
  vuelo completo ahora. Las donaciones suman un bono para el piloto."
- **Misión**: en lugar de la barra de recaudación, "Pago base $X · Bono $Y (N donaciones)". Botón "Sumar un bono" para
  miembros mientras la misión esté abierta y no sean su piloto. En `funding`: "Esperando el pago del creador".
- **Estado `funding_failed`**: si `funded = 0`, "No se financió"; si no, "Nadie la tomó a tiempo: los fondos vuelven a
  sus dueños". Mostrar a cada donante su plazo para reasignar ("hasta el …") y que después se devuelve solo.
- **Disponibles** (pestaña Pilotar): mostrar base + bono y "quedan N días para tomarla".
- Mapa y listas públicas: ocultar las misiones `funding_failed` con `funded = 0` (el creador nunca pagó); solo las ve su
  creador en su panel (decisión mía).
- Textos de la home, el pie y `DonateDialog` que hablan de "meta" o "recaudar": ajustarlos al nuevo modelo.

### Despliegue

1. En WSL: `anchor build`, `cargo test` (LiteSVM). Si el `.so` creció más que el espacio del programa,
   `solana program extend` antes de `anchor deploy --provider.cluster devnet` (o `anchor upgrade`).
2. `npm run codegen` para regenerar el cliente TS desde el IDL nuevo.
3. Migración `0007` con el MCP de Supabase y actualizar `supabase/setup.sql`.
4. Actualizar `DEMO_DURATIONS` en Vercel (seis valores) y desplegar.
5. Recargar USDC del operador si la demo lo necesita. Smoke en devnet: crear con pago simulado, bono de otro miembro,
   tomar, entregar, aprobar y ver base + bono pagados; y una misión que vence sin piloto con devolución automática.

### Pruebas

- Programa (LiteSVM): depósito del creador exacto pasa a `Available` y fija `take_deadline`; monto distinto falla; bono en
  cada estado abierto; bono del piloto falla; bono en `Paid` falla; vencimiento de toma → `FundingFailed` y `refund`
  devuelve todo; volver a `Available` reinicia el plazo; `reassign` a una misión abierta suma bono; pago al piloto incluye
  bonos (rápido y mapeo).
- App (vitest): la regla de qué donaciones devuelve el tick (creador inmediato, resto después de `CLAIM_SECS`, nada si
  ya hubo `refund` o `reassign`).
- Actualizar `spec.md` (US1, US4, US6 y sus FR), `data-model.md`, el seed de demo y el guion del README.

## Queda para quien construye

- Nombres exactos de errores, eventos y componentes, y si la pantalla de rol es un diálogo o una página.
- Cómo se ve en detalle el panel del creador.
- Cómo se guarda en el seed el estado de las misiones de demo con el nuevo modelo.
