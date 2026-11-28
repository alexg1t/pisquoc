# Contract: programa onchain `pisquoc_escrow` (Solana devnet)

Es la interfaz pública del producto: cualquiera puede leer las cuentas y ejecutar los cranks.
Código: `anchor/programs/pisquoc_escrow/src/lib.rs`. IDL: `anchor/idl/pisquoc_escrow.json`.
Program ID: se completa al desplegar (`NEXT_PUBLIC_PISQUOC_PROGRAM_ID`).

Montos en unidades base de USDC (u64, 6 decimales). Tiempos en `i64` unix (segundos), tomados de
`Clock::get()?.unix_timestamp`.

## PDAs

| Cuenta | Seeds | Autoridad / notas |
|---|---|---|
| `Config` | `["config"]` | Una sola |
| `Mission` | `["mission", mission_id: [u8;16]]` | `mission_id` = UUID de la misión en Supabase, en bytes |
| `vault` (TokenAccount) | `["vault", mission.key()]` | `token::mint = config.usdc_mint`, `token::authority = mission` |
| `Donation` | `["donation", mission.key(), donation_id: [u8;16]]` | `donation_id` = UUID del evento de donación en Supabase |

## Cuentas

**Config**: `admin: Pubkey`, `operator: Pubkey`, `usdc_mint: Pubkey`, `bump: u8`.

**Mission**:
- `mission_id: [u8;16]`, `creator: Pubkey`, `kind: Kind` (QuickReport | Mapping),
  `status: Status`, `part: Part` (Single | Raw | Ortho)
- `goal`, `funded`, `paid`, `refunded: u64`
- `pilot: Pubkey` (`Pubkey::default()` = sin piloto), `reject_count: u8`
- Plazos: `funding_deadline`, `flight_deadline`, `ortho_deadline`, `review_deadline: i64`
- Duraciones: `flight_secs`, `ortho_secs`, `review_secs: i64`
- Hashes: `raw_hash: [u8;32]`, `final_hash: [u8;32]`
- `demo: bool`, `bump: u8`, `vault_bump: u8`

`Status`: `Funding | Available | InFlight | InReview | ProcessingOrtho | InReviewOrtho | Paid |
Partial | FundingFailed`.

**Donation**: `mission: Pubkey`, `donation_id: [u8;16]`, `donor: Pubkey`, `amount: u64`,
`source: Source` (Pollar | Simulated | Reassigned), `settled: bool`, `bump: u8`.

## Constantes

| Constante | Valor |
|---|---|
| `FUNDING_SECS` | 604 800 (7 días) |
| `FLIGHT_SECS` | 43 200 (12 h) |
| `ORTHO_SECS` | 172 800 (48 h) |
| `REVIEW_SECS` | 259 200 (72 h) |
| `DEMO_MIN_SECS` | 5 |

## Instrucciones

| Instrucción | Signer | Args | Cuentas clave | Reglas | Efecto |
|---|---|---|---|---|---|
| `initialize` | admin (payer) | `operator` | config (init), usdc_mint | Una sola vez | Crea la config |
| `create_mission` | operator (payer) | `mission_id, kind, goal, creator, demo, funding_secs, flight_secs, ortho_secs, review_secs` | config, mission (init), vault (init), usdc_mint | `goal > 0`. Si `!demo`, las duraciones son las constantes; si `demo`, todas ≥ `DEMO_MIN_SECS` | `status = Funding`, `funding_deadline = now + funding_secs`. Evento `MissionCreated` |
| `deposit` | operator | `donation_id, amount, donor, source` | config, mission, vault, operator_token (ATA del operador), donation (init) | `status == Funding`, `now < funding_deadline`, `0 < amount ≤ goal − funded`, `source ≠ Reassigned` | Transfiere operator_token → vault. `funded += amount`. Si `funded == goal`, `status = Available`. Evento `Deposited` |
| `take` | operator | `pilot` | config, mission | `status == Available`, `pilot ≠ creator`, `pilot ≠ default` | `pilot`, `part = Single` (QuickReport) o `Raw` (Mapping), `reject_count = 0`, `flight_deadline = now + flight_secs`, `status = InFlight`. Evento `Taken` |
| `submit_delivery` | operator | `hash: [u8;32]` | config, mission | `InFlight` y `now < flight_deadline`, o `ProcessingOrtho` y `now < ortho_deadline` | Single/Raw: `raw_hash` (Raw) o `final_hash` (Single), `review_deadline = now + review_secs`, `status = InReview`. Ortho: `final_hash`, `review_deadline`, `status = InReviewOrtho`. Evento `Delivered` |
| `approve` | operator (payer de la ATA) | — | config, mission, vault, pilot (`== mission.pilot`), pilot_token (ATA del piloto, `init_if_needed`) | `status ∈ {InReview, InReviewOrtho}` | Paga (ver abajo). Evento `Approved { auto: false }` |
| `crank_auto_approve` | **cualquiera** (payer) | — | las mismas que `approve` | `status ∈ {InReview, InReviewOrtho}`, `now ≥ review_deadline` | Igual que `approve`. Evento `Approved { auto: true }` |
| `reject` | operator | — | config, mission | `InReview`: si `reject_count == 0` → `InFlight` (`reject_count = 1`, `flight_deadline = now + flight_secs`: un plazo completo para reenviar, porque la revisión puede durar más que el vuelo); si no → `Available` y se limpia el piloto. `InReviewOrtho`: si `reject_count == 0` → `ProcessingOrtho` (`reject_count = 1`, `ortho_deadline = now + ortho_secs`); si no → `Partial` | Evento `Rejected` |
| `crank_expire` | **cualquiera** | — | mission | `Funding`, `now ≥ funding_deadline` y `funded < goal` → `FundingFailed`. `InFlight` y `now ≥ flight_deadline` → `Available` (se limpia el piloto). `ProcessingOrtho` y `now ≥ ortho_deadline` → `Partial`. Otro caso → error `NothingToExpire` | Evento `Expired { from }` |
| `refund` | **cualquiera** (payer de la ATA) | — | mission, vault, donation (`has_one = mission`), donor (`== donation.donor`), donor_token (ATA, `init_if_needed`) | `status ∈ {FundingFailed, Partial}` y `!donation.settled` | `share = amount × (funded − paid) / funded` (u128). Transfiere vault → donor_token. `refunded += share`, `settled = true`. Evento `Refunded` |
| `reassign` | operator | `new_donation_id` | config, mission (origen), vault (origen), donation, target_mission, target_vault, new_donation (init) | El origen está en `{FundingFailed, Partial}`, `!settled`; el destino está en `Funding`, `now < target.funding_deadline` y `share ≤ goal − funded` del destino | Vault → target_vault. Origen: `refunded += share`, `settled = true`. Destino: `funded += share`, crea una Donation con `source = Reassigned` y el mismo `donor`. Si se completa la meta → `Available`. Evento `Reassigned` |

**Pago en `approve` y `crank_auto_approve`:**
- `Single`: `amount = funded − paid` y `status = Paid`.
- `Raw`: `amount = funded / 2` (floor), `status = ProcessingOrtho`, `part = Ortho`,
  `reject_count = 0` y `ortho_deadline = now + ortho_secs` (el plazo corre desde la aprobación).
- `Ortho`: `amount = funded − paid` y `status = Paid`.

En todos los casos se transfiere vault → pilot_token, firmado con las seeds de la misión, y
`paid += amount`.

**Invariante**: `funded = paid + refunded + vault.amount`, salvo el polvo de redondeo de `refund`.
Ninguna instrucción transfiere desde la bóveda a una cuenta que no sea la ATA de `mission.pilot` o
la de `donation.donor`, ni a otra bóveda de PisquOC en `reassign`.

Las ATAs del piloto y del donante usan `init_if_needed` (feature `init-if-needed` de
`anchor-lang`).

## Fuera del programa

Los fondos que **nunca entraron** a una bóveda (el excedente, o un `deposit` rechazado) los
devuelve el operador al donante con una transferencia SPL normal. Queda registrado como evento
`excess_refund` (constitución II). El programa no puede mover esos fondos porque no son suyos.

## Errores (`PisquocError`)

`Unauthorized`, `InvalidState`, `DeadlinePassed`, `DeadlineNotReached`, `NothingToExpire`,
`ZeroAmount`, `ExceedsRemaining`, `PilotIsCreator`, `WrongPilot`, `WrongDonor`, `AlreadySettled`,
`InvalidDurations`, `InvalidSource`, `MathOverflow`.

## Eventos (`emit!`)

`MissionCreated{mission, goal, demo}`, `Deposited{mission, donation, donor, amount, source}`,
`Taken{mission, pilot}`, `Delivered{mission, part, hash}`, `Approved{mission, pilot, amount, part,
auto}`, `Rejected{mission, reject_count, status}`, `Expired{mission, from}`, `Refunded{mission, donation,
donor, amount}`, `Reassigned{from, to, donation, amount}`.

## Verificación pública (SC-008, SC-009)

1. En la línea de tiempo, hacer clic en el enlace de un evento. Abre el explorer de devnet con la
   firma, que muestra la instrucción del programa y su evento.
2. Leer la cuenta `Mission` en el explorer: muestra `status`, `funded`, `paid`, `pilot` y los
   hashes.
3. El saldo de la bóveda (`["vault", mission]`) cumple el invariante.
