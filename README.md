# PisquOC

**Drone missions for disaster risk management in Peru: paid by whoever creates them, with bonuses from donors, and
verifiable onchain.**

[Live app](https://pisquoc.vercel.app) (devnet) · [Program on Solana Explorer](https://explorer.solana.com/address/TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw?cluster=devnet) ·
[Leer en español](README.es.md)

*Pisqu* means bird in Quechua; *OC* stands for onchain. A community at risk, a municipality or an NGO publishes a drone
mission: a quick report after a mudslide (*huaico*), or a preventive mapping before the rainy season. The creator pays
for the whole flight up front, other members can add a bonus for the pilot, a pilot flies it and delivers images or an
orthomosaic, and gets paid. **The money sits in an escrow run by a Solana program: it can only go to the assigned
pilot or back to whoever put it in.**

## How it works

1. **Mission.** The creator draws the area on a map that stays inside Peru, or starts from an official alert
   (SENAMHI, INDECI, CENEPRED, read with Firecrawl) that prefills it. They pick the type (quick report or mapping with
   altitude and overlaps) and the pilot payment. They can also:
   - **limit the allowed drones** (DJI Air 2S, Matrice 4E, Matrice 350 RTK + P1) when their team needs a given image
     quality. Each model shows its approximate ground resolution (cm/px) at the mission altitude;
   - **suggest up to 3 safe takeoff points** with a note and a "Directions" link. The pilot decides.
2. **Payment.** The creator pays the full flight with their Pollar account (email or Google login, embedded Solana
   wallet, devnet USDC). The server verifies the transfer onchain and deposits it into the mission's PDA vault
   (`deposit`). Other members can add bonuses the same way.
3. **Flight.** A pilot with verified identity, and an allowed drone if the mission requires one, takes the mission
   and has **12 h** to deliver. The flight plan follows the pilot's drone: a KML polygon for DJI Pilot 2 (Matrice), or
   a Litchi CSV grid computed from the Air 2S camera, the altitude and the overlaps. The delivery hash is stored in the
   mission account.
4. **Payout.** The creator approves and the program pays the pilot in the same instruction. Mapping pays 50 % for the
   raw images and 50 % for the orthomosaic, which then appears in a satellite-vs-drone comparison slider. If nobody
   reviews within **72 h**, anyone can trigger the auto-approval.
5. **Rules nobody can skip.** Deadlines, auto-approval and proportional refunds are **permissionless** instructions
   enforced by Solana's `Clock`. If nobody takes a mission within 7 days it fails: the creator is refunded at once, and
   each donor can move their bonus to a nearby mission or gets it back automatically after 72 h.

The whole interface is available in Spanish and English (ES | EN switch in the header).

## What the program guarantees (and what it doesn't)

| Guaranteed onchain | Depends on the operator |
|---|---|
| Funds only leave to the assigned pilot or to the recorded donor (`WrongPilot` / `WrongDonor`) | That the creator's approval is genuine (the server signs on their behalf) |
| Amounts: 100 % or 50/50, and refunds proportional to what was retained | That the assigned pilot is who they claim to be (Pollar identity and KYC) |
| Exact real deadlines (7 d / 12 h / 48 h / 72 h); demo missions are labeled | That the pilot really owns the drone they declared |
| Expiries and auto-approval can be executed by anyone | |

Pollar's managed wallets don't sign instructions for third-party programs, so the server acts as **operator** after
verifying the user's session. Future work: users with an external wallet sign directly.

## Onchain

- Program `pisquoc_escrow` (Anchor 1.0), Program ID `TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw` (**devnet**). See
  [`anchor/README.md`](anchor/README.md) and the contract in
  [`specs/001-pisquoc-mvp/contracts/program.md`](specs/001-pisquoc-mvp/contracts/program.md).
- 11 LiteSVM tests with a warped clock (`cd anchor && anchor build && cargo test`), plus Vitest for the off-chain
  logic (`npm test`).
- **Verify a payout:** in a mission's timeline, open "Verify on the public ledger". The explorer shows the `approve`
  instruction moving USDC from the vault to the pilot. The `Mission` account shows `funded`, `paid`, `pilot` and the
  delivery hashes.

## What is simulated, and why

| Piece | Status | Why |
|---|---|---|
| Identity check (KYC) | An admin approves it (labeled "simulated"); Pollar's `<KycModal>` is wired for when a provider covers Peru | Pollar's KYC coverage for Peru isn't confirmed |
| Yape / Plin / card, withdrawal to soles | Off in production. Behind the `DEMO_FIAT_SIMULATED` flag: paid from the operator fund, recorded as `Donation.source = Simulated` | Pollar has no PEN on/off-ramp yet |
| Demo users without login | Off in production. Behind `DEMO_MODE` + `DEMO_LOGIN` as a fallback if Pollar fails live | — |

Everything else in production runs with real Pollar accounts and real transactions on Solana devnet.

## Demo script (≈ 5 min, real accounts)

**Before presenting**
- Three Pollar accounts: a **creator** (also the admin, listed in `ADMIN_POLLAR_IDS`), a **pilot** and a **donor**.
- Each wallet needs devnet USDC from [faucet.circle.com](https://faucet.circle.com) (Solana Devnet) and a little SOL
  for network fees from [faucet.solana.com](https://faucet.solana.com). Pollar doesn't pay Solana fees for this app.
- The pilot requests identity verification in My panel and the admin approves it in Admin. The pilot also adds their
  drones in My panel.
- Prepare one mission in each state, ticking **Demo mission** (admin only) so deadlines are minutes, not days: one
  available, one in review and one paid. Record a backup video of the full flow.

**On stage**
1. **Map.** The map stays inside Peru and shows official alerts. Switch ES | EN.
2. **Create.** As the creator, open an alert and choose "Create mission here": it comes prefilled. Choose Mapping,
   limit drones and show the cm/px per model, mark two takeoff points, tick Demo mission and pay with the Pollar
   account. The timeline links to the `deposit` in the explorer.
3. **Bonus.** As the donor, add a bonus: it goes to the same vault.
4. **Take.** As the pilot, take the mission choosing the drone, and download the plan (Litchi CSV for the Air 2S,
   KML for DJI Pilot 2). The takeoff points have "Directions".
5. **Deliver and get paid.** The pilot uploads the raw images; the creator approves and 50 % leaves the vault. Show
   it in the explorer and in "My balance".
6. **Orthomosaic.** The pilot uploads the orthomosaic with its bounds and date: the satellite-vs-drone slider appears.
   The creator approves and the other 50 % is paid.
7. **Rules nobody can skip.** A demo mission left unreviewed auto-approves within minutes (or anyone runs
   `npx tsx scripts/crank.mts <mission id> <wallet.json>`).
8. **Close.** Municipalities and NGOs as paying clients, direct signing with external wallets, and mainnet.

## Stack

Next.js 16 (App Router) on Vercel · Supabase (Postgres + RLS, Storage, pg_cron + pg_net) · Pollar (login, wallets,
`sendPayment`) · Solana devnet with `@solana/kit` and a Codama client · Leaflet + Geoman · Firecrawl · shadcn/ui.

## Run locally

```bash
cp .env.example .env.local          # fill in Supabase, Pollar, operator, Firecrawl and secrets
npm install
npm test                            # Vitest (off-chain logic)
npm run dev
```

**Program** (in WSL, `/mnt/d/hacksol/anchor`): `anchor build && cargo test`, then
`solana program deploy target/deploy/pisquoc_escrow.so --program-id target/deploy/pisquoc_escrow-keypair.json --url devnet`.

**Operator and config** (in WSL):

```bash
npx tsx scripts/create-operator.mts ~/.config/solana/id.json            # prints OPERATOR_SECRET_KEY once
npx tsx scripts/initialize-config.mts ~/.config/solana/id.json <OPERATOR_ADDRESS>
OPERATOR_SECRET_KEY=... npx tsx scripts/smoke-devnet.mts                 # needs devnet USDC on the operator
```

The operator pays the fees for program instructions and needs devnet SOL.

**Supabase:** apply `supabase/migrations/*.sql` (`supabase db push` or the SQL editor), or `supabase/setup.sql` in one
go. The pg_cron jobs do nothing until Vault has `app_url` and `cron_secret`: load them with
`npx tsx scripts/set-cron-config.mts <app url>` (uses the service role and `CRON_SECRET` from `.env.local`).

**Flags:** `DEMO_MODE` enables demo missions with short deadlines; `DEMO_DURATIONS` is six values in seconds:
`payment,flight,ortho,review,take,claim` (default `300,120,180,120,600,120`). `DEMO_LOGIN` / `NEXT_PUBLIC_DEMO_LOGIN`
and `DEMO_FIAT_SIMULATED` / `NEXT_PUBLIC_DEMO_FIAT_SIMULATED` turn on the simulated pieces above.

## Deploy on Vercel

1. `npx vercel link`, then `npx vercel env add` for each variable in `.env.example`. `NEXT_PUBLIC_*` are also needed at
   build time.
2. `npx vercel --prod`.
3. `npx tsx scripts/set-cron-config.mts https://<production url>`. `CRON_SECRET` must match on Vercel. pg_cron calls
   `/api/cron/tick` every minute and `/api/cron/alerts` every hour.

Design docs: [`docs/superpowers/specs/`](docs/superpowers/specs/) · Spec, plan and tasks:
[`specs/001-pisquoc-mvp/`](specs/001-pisquoc-mvp/) · Constitution: [`.specify/memory/constitution.md`](.specify/memory/constitution.md).
