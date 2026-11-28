//! Tests LiteSVM de pisquoc_escrow (constitución VII). El `Clock` se adelanta para probar los
//! plazos reales (1 h / 7 d / 12 h / 48 h / 72 h) sin esperar.

use anchor_lang::{
    prelude::Pubkey, solana_program::instruction::Instruction, AccountDeserialize, InstructionData,
    ToAccountMetas,
};
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::TokenAccount;
use litesvm::{
    types::{FailedTransactionMetadata, TransactionMetadata},
    LiteSVM,
};
use litesvm_token::{CreateAssociatedTokenAccount, CreateMint, MintTo};
use pisquoc_escrow::{
    self as pq, accounts, instruction, Durations, Kind, Mission, Part, Source, Status,
    FLIGHT_SECS, FUNDING_SECS, ORTHO_SECS, REVIEW_SECS, TAKE_SECS,
};
use solana_keypair::Keypair;
use solana_message::{Message, VersionedMessage};
use solana_signer::Signer;
use solana_transaction::versioned::VersionedTransaction;

const ONE: u64 = 1_000_000; // 1 USDC (6 decimales)
const HASH: [u8; 32] = [7; 32];

type TxResult = Result<TransactionMetadata, FailedTransactionMetadata>;

struct Env {
    svm: LiteSVM,
    admin: Keypair,
    operator: Keypair,
    stranger: Keypair,
    mint: Pubkey,
    operator_token: Pubkey,
    config: Pubkey,
}

fn id(n: u8) -> [u8; 16] {
    [n; 16]
}

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &pq::ID).0
}

fn mission_pda(mission_id: [u8; 16]) -> Pubkey {
    pda(&[b"mission", mission_id.as_ref()])
}

fn vault_pda(mission: &Pubkey) -> Pubkey {
    pda(&[b"vault", mission.as_ref()])
}

fn donation_pda(mission: &Pubkey, donation_id: [u8; 16]) -> Pubkey {
    pda(&[b"donation", mission.as_ref(), donation_id.as_ref()])
}

fn assert_err(res: TxResult, code: &str) {
    let e = res.expect_err(&format!("se esperaba el error {code}"));
    assert!(
        e.meta.logs.iter().any(|l| l.contains(code)),
        "se esperaba {code}, logs: {:#?}",
        e.meta.logs
    );
}

impl Env {
    fn new() -> Self {
        let mut svm = LiteSVM::new();
        svm.add_program(pq::ID, include_bytes!("../../../target/deploy/pisquoc_escrow.so"))
            .unwrap();
        let admin = Keypair::new();
        let operator = Keypair::new();
        let stranger = Keypair::new();
        for k in [&admin, &operator, &stranger] {
            svm.airdrop(&k.pubkey(), 100_000_000_000).unwrap();
        }
        let mint = CreateMint::new(&mut svm, &admin).decimals(6).send().unwrap();
        let operator_token = CreateAssociatedTokenAccount::new(&mut svm, &admin, &mint)
            .owner(&operator.pubkey())
            .send()
            .unwrap();
        MintTo::new(&mut svm, &admin, &mint, &operator_token, 10_000 * ONE).send().unwrap();

        let mut env = Env {
            svm,
            admin,
            operator,
            stranger,
            mint,
            operator_token,
            config: pda(&[b"config"]),
        };
        let ix = Instruction::new_with_bytes(
            pq::ID,
            &instruction::Initialize { operator: env.operator.pubkey() }.data(),
            accounts::Initialize {
                admin: env.admin.pubkey(),
                config: env.config,
                usdc_mint: env.mint,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        );
        let admin = env.admin.insecure_clone();
        env.send(&[ix], &admin, &[&admin]).unwrap();
        env
    }

    fn send(&mut self, ixs: &[Instruction], payer: &Keypair, signers: &[&Keypair]) -> TxResult {
        self.svm.expire_blockhash();
        let bh = self.svm.latest_blockhash();
        let msg = Message::new_with_blockhash(ixs, Some(&payer.pubkey()), &bh);
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
        self.svm.send_transaction(tx)
    }

    fn op(&mut self, ix: Instruction) -> TxResult {
        let op = self.operator.insecure_clone();
        self.send(&[ix], &op, &[&op])
    }

    fn now(&self) -> i64 {
        self.svm.get_sysvar::<anchor_lang::prelude::Clock>().unix_timestamp
    }

    fn warp(&mut self, secs: i64) {
        let mut c = self.svm.get_sysvar::<anchor_lang::prelude::Clock>();
        c.unix_timestamp += secs;
        self.svm.set_sysvar(&c);
    }

    fn mission(&self, pk: &Pubkey) -> Mission {
        let acc = self.svm.get_account(pk).expect("falta la cuenta Mission");
        Mission::try_deserialize(&mut acc.data.as_slice()).unwrap()
    }

    fn balance(&self, token_account: &Pubkey) -> u64 {
        self.svm
            .get_account(token_account)
            .map(|a| TokenAccount::try_deserialize(&mut a.data.as_slice()).unwrap().amount)
            .unwrap_or(0)
    }

    fn ata(&self, owner: &Pubkey) -> Pubkey {
        get_associated_token_address(owner, &self.mint)
    }

    // ---- builders de instrucciones

    fn create_ix(
        &self,
        signer: &Pubkey,
        mission_id: [u8; 16],
        kind: Kind,
        goal: u64,
        creator: Pubkey,
        demo: bool,
        durations: Durations,
    ) -> Instruction {
        let mission = mission_pda(mission_id);
        Instruction::new_with_bytes(
            pq::ID,
            &instruction::CreateMission { mission_id, kind, goal, creator, demo, durations }.data(),
            accounts::CreateMission {
                operator: *signer,
                config: self.config,
                mission,
                vault: vault_pda(&mission),
                usdc_mint: self.mint,
                token_program: anchor_spl::token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    fn create(&mut self, n: u8, kind: Kind, goal: u64, creator: Pubkey) -> Pubkey {
        let ix = self.create_ix(
            &self.operator.pubkey(),
            id(n),
            kind,
            goal,
            creator,
            false,
            Durations::standard(),
        );
        self.op(ix).unwrap();
        mission_pda(id(n))
    }

    fn deposit_ix(&self, mission: &Pubkey, donation_id: [u8; 16], amount: u64, donor: Pubkey, source: Source) -> Instruction {
        Instruction::new_with_bytes(
            pq::ID,
            &instruction::Deposit { donation_id, amount, donor, source }.data(),
            accounts::Deposit {
                operator: self.operator.pubkey(),
                config: self.config,
                mission: *mission,
                vault: vault_pda(mission),
                operator_token: self.operator_token,
                donation: donation_pda(mission, donation_id),
                usdc_mint: self.mint,
                token_program: anchor_spl::token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    fn deposit(&mut self, mission: &Pubkey, d: u8, amount: u64, donor: Pubkey) -> TxResult {
        let ix = self.deposit_ix(mission, id(d), amount, donor, Source::Pollar);
        self.op(ix)
    }

    fn op_ix(&self, mission: &Pubkey, data: Vec<u8>) -> Instruction {
        Instruction::new_with_bytes(
            pq::ID,
            &data,
            accounts::OperatorMission {
                operator: self.operator.pubkey(),
                config: self.config,
                mission: *mission,
            }
            .to_account_metas(None),
        )
    }

    fn take(&mut self, mission: &Pubkey, pilot: Pubkey) -> TxResult {
        let ix = self.op_ix(mission, instruction::Take { pilot }.data());
        self.op(ix)
    }

    fn submit(&mut self, mission: &Pubkey) -> TxResult {
        let ix = self.op_ix(mission, instruction::SubmitDelivery { hash: HASH }.data());
        self.op(ix)
    }

    fn reject(&mut self, mission: &Pubkey) -> TxResult {
        let ix = self.op_ix(mission, instruction::Reject {}.data());
        self.op(ix)
    }

    fn pay_ix(&self, payer: &Pubkey, mission: &Pubkey, pilot: &Pubkey, auto: bool) -> Instruction {
        let data = if auto {
            instruction::CrankAutoApprove {}.data()
        } else {
            instruction::Approve {}.data()
        };
        Instruction::new_with_bytes(
            pq::ID,
            &data,
            accounts::PayPilot {
                payer: *payer,
                config: self.config,
                mission: *mission,
                vault: vault_pda(mission),
                pilot: *pilot,
                pilot_token: self.ata(pilot),
                usdc_mint: self.mint,
                token_program: anchor_spl::token::ID,
                associated_token_program: anchor_spl::associated_token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    fn approve(&mut self, mission: &Pubkey, pilot: &Pubkey) -> TxResult {
        let ix = self.pay_ix(&self.operator.pubkey(), mission, pilot, false);
        self.op(ix)
    }

    fn stranger_send(&mut self, ix: Instruction) -> TxResult {
        let s = self.stranger.insecure_clone();
        self.send(&[ix], &s, &[&s])
    }

    fn expire_ix(&self, mission: &Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            pq::ID,
            &instruction::CrankExpire {}.data(),
            accounts::CrankExpire { mission: *mission }.to_account_metas(None),
        )
    }

    fn refund_ix(&self, payer: &Pubkey, mission: &Pubkey, d: u8, donor: &Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            pq::ID,
            &instruction::Refund {}.data(),
            accounts::Refund {
                payer: *payer,
                config: self.config,
                mission: *mission,
                vault: vault_pda(mission),
                donation: donation_pda(mission, id(d)),
                donor: *donor,
                donor_token: self.ata(donor),
                usdc_mint: self.mint,
                token_program: anchor_spl::token::ID,
                associated_token_program: anchor_spl::associated_token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    fn reassign_ix(&self, from: &Pubkey, d: u8, to: &Pubkey, nd: u8) -> Instruction {
        Instruction::new_with_bytes(
            pq::ID,
            &instruction::Reassign { new_donation_id: id(nd) }.data(),
            accounts::Reassign {
                operator: self.operator.pubkey(),
                config: self.config,
                mission: *from,
                vault: vault_pda(from),
                donation: donation_pda(from, id(d)),
                target_mission: *to,
                target_vault: vault_pda(to),
                new_donation: donation_pda(to, id(nd)),
                usdc_mint: self.mint,
                token_program: anchor_spl::token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    /// Misión con el pago base del creador (`Available`). Su donación es `n * 10 + 1`.
    fn funded(&mut self, n: u8, kind: Kind, goal: u64, creator: Pubkey) -> Pubkey {
        let m = self.create(n, kind, goal, creator);
        self.deposit(&m, n * 10 + 1, goal, creator).unwrap();
        assert_eq!(self.mission(&m).status, Status::Available);
        m
    }
}

fn keys() -> (Pubkey, Pubkey, Pubkey, Pubkey) {
    // creador, piloto, donante 1, donante 2
    (
        Keypair::new().pubkey(),
        Keypair::new().pubkey(),
        Keypair::new().pubkey(),
        Keypair::new().pubkey(),
    )
}

// ---------------------------------------------------------------------------------------------

#[test]
fn quick_report_full_flow_with_bonuses() {
    let mut env = Env::new();
    let (creator, pilot, d1, d2) = keys();
    let m = env.create(1, Kind::QuickReport, 10 * ONE, creator);

    // En Funding solo entra el pago base exacto.
    assert_err(env.deposit(&m, 10, 4 * ONE, d1), "WrongBaseAmount");
    env.deposit(&m, 11, 10 * ONE, creator).unwrap();
    let mm = env.mission(&m);
    assert_eq!((mm.status, mm.funded), (Status::Available, 10 * ONE));
    assert_eq!(mm.take_deadline, env.now() + TAKE_SECS);

    // Bonos sin tope mientras la misión está activa.
    env.deposit(&m, 12, 4 * ONE, d1).unwrap();
    env.take(&m, pilot).unwrap();
    let mm = env.mission(&m);
    assert_eq!((mm.status, mm.part, mm.pilot), (Status::InFlight, Part::Single, pilot));
    assert_eq!(mm.flight_deadline, env.now() + FLIGHT_SECS);
    env.deposit(&m, 13, 6 * ONE, d2).unwrap();
    assert_err(env.deposit(&m, 14, ONE, pilot), "PilotCannotDonate");

    env.submit(&m).unwrap();
    let mm = env.mission(&m);
    assert_eq!((mm.status, mm.final_hash), (Status::InReview, HASH));
    assert_eq!(mm.review_deadline, env.now() + REVIEW_SECS);
    env.deposit(&m, 15, 5 * ONE, d1).unwrap();

    // El piloto cobra base + bonos.
    env.approve(&m, &pilot).unwrap();
    let mm = env.mission(&m);
    assert_eq!((mm.status, mm.paid), (Status::Paid, 25 * ONE));
    assert_eq!(env.balance(&env.ata(&pilot)), 25 * ONE);
    assert_eq!(env.balance(&vault_pda(&m)), 0);

    // Aprobar otra vez no paga dos veces; ya no entran bonos.
    assert_err(env.approve(&m, &pilot), "InvalidState");
    assert_err(env.deposit(&m, 16, ONE, d1), "InvalidState");
}

#[test]
fn mapping_split_and_ortho_deadline_from_approval() {
    let mut env = Env::new();
    let (creator, pilot, d1, _) = keys();
    let goal = 11 * ONE + 1; // impar
    let m = env.funded(2, Kind::Mapping, goal, creator);

    env.take(&m, pilot).unwrap();
    assert_eq!(env.mission(&m).part, Part::Raw);
    env.submit(&m).unwrap();
    assert_eq!(env.mission(&m).raw_hash, HASH);

    // El creador tarda 60 h en aprobar (dentro de las 72 h). El plazo del ortomosaico
    // debe correr desde la aprobación, no desde la entrega.
    env.warp(60 * 3600);
    env.approve(&m, &pilot).unwrap();
    let mm = env.mission(&m);
    assert_eq!((mm.status, mm.part), (Status::ProcessingOrtho, Part::Ortho));
    assert_eq!(mm.paid, goal / 2);
    assert_eq!(mm.ortho_deadline, env.now() + ORTHO_SECS);
    assert_eq!(env.balance(&env.ata(&pilot)), goal / 2);

    // Un bono que llega después de las crudas se paga con el ortomosaico.
    env.deposit(&m, 22, 3 * ONE, d1).unwrap();
    env.warp(47 * 3600);
    env.submit(&m).unwrap();
    assert_eq!(env.mission(&m).status, Status::InReviewOrtho);
    env.approve(&m, &pilot).unwrap();
    let mm = env.mission(&m);
    assert_eq!((mm.status, mm.paid), (Status::Paid, goal + 3 * ONE));
    assert_eq!(env.balance(&env.ata(&pilot)), goal + 3 * ONE);
    assert_eq!(env.balance(&vault_pda(&m)), 0);
}

#[test]
fn double_reject_quick_and_ortho() {
    let mut env = Env::new();
    let (creator, pilot, _, _) = keys();

    // Reporte rápido: rechazo, reenvío, rechazo → vuelve a Available sin pago y con plazo de toma nuevo.
    let m = env.funded(3, Kind::QuickReport, 10 * ONE, creator);
    env.take(&m, pilot).unwrap();
    env.submit(&m).unwrap();
    env.warp(20 * 3600); // más que el plazo de vuelo original
    env.reject(&m).unwrap();
    let mm = env.mission(&m);
    assert_eq!((mm.status, mm.reject_count), (Status::InFlight, 1));
    assert_eq!(mm.flight_deadline, env.now() + FLIGHT_SECS); // plazo nuevo para reenviar
    env.submit(&m).unwrap();
    env.reject(&m).unwrap();
    let mm = env.mission(&m);
    assert_eq!((mm.status, mm.pilot, mm.paid), (Status::Available, Pubkey::default(), 0));
    assert_eq!(mm.take_deadline, env.now() + TAKE_SECS);

    // Mapeo: doble rechazo del ortomosaico → Partial con el 50 % retenido.
    let m = env.funded(4, Kind::Mapping, 10 * ONE, creator);
    env.take(&m, pilot).unwrap();
    env.submit(&m).unwrap();
    env.approve(&m, &pilot).unwrap();
    env.submit(&m).unwrap();
    env.reject(&m).unwrap();
    assert_eq!(env.mission(&m).status, Status::ProcessingOrtho);
    env.submit(&m).unwrap();
    env.reject(&m).unwrap();
    let mm = env.mission(&m);
    assert_eq!((mm.status, mm.paid), (Status::Partial, 5 * ONE));
    assert_eq!(env.balance(&vault_pda(&m)), 5 * ONE);
}

#[test]
fn expirations_by_third_party() {
    let mut env = Env::new();
    let (creator, pilot, _, _) = keys();

    // El creador nunca pagó.
    let m1 = env.create(5, Kind::QuickReport, 10 * ONE, creator);
    // Vuelo vencido.
    let m2 = env.funded(6, Kind::QuickReport, 10 * ONE, creator);
    env.take(&m2, pilot).unwrap();
    // Ortomosaico vencido.
    let m3 = env.funded(7, Kind::Mapping, 10 * ONE, creator);
    env.take(&m3, pilot).unwrap();
    env.submit(&m3).unwrap();
    env.approve(&m3, &pilot).unwrap();
    // Nadie la toma.
    let m5 = env.funded(9, Kind::QuickReport, 10 * ONE, creator);

    // Antes de los plazos no hay nada que vencer.
    for m in [m1, m5] {
        let ix = env.expire_ix(&m);
        assert_err(env.stranger_send(ix), "NothingToExpire");
    }

    env.warp(ORTHO_SECS + 1);
    for (m, expected) in [
        (m1, Status::FundingFailed),
        (m2, Status::Available),
        (m3, Status::Partial),
    ] {
        let ix = env.expire_ix(&m);
        env.stranger_send(ix).unwrap();
        assert_eq!(env.mission(&m).status, expected);
    }
    let mm = env.mission(&m2);
    assert_eq!((mm.pilot, mm.take_deadline), (Pubkey::default(), env.now() + TAKE_SECS));
    let ix = env.expire_ix(&m5);
    assert_err(env.stranger_send(ix), "NothingToExpire"); // la toma todavía no vence

    env.warp(TAKE_SECS);
    let ix = env.expire_ix(&m5);
    env.stranger_send(ix).unwrap();
    assert_eq!(env.mission(&m5).status, Status::FundingFailed);

    // Un pago base después de su ventana falla.
    let m4 = env.create(8, Kind::QuickReport, 10 * ONE, creator);
    env.warp(FUNDING_SECS);
    assert_err(env.deposit(&m4, 81, 10 * ONE, creator), "DeadlinePassed");
}

#[test]
fn auto_approve_by_third_party() {
    let mut env = Env::new();
    let (creator, pilot, _, _) = keys();
    let m = env.funded(10, Kind::QuickReport, 10 * ONE, creator);
    env.take(&m, pilot).unwrap();
    env.submit(&m).unwrap();

    let stranger = env.stranger.pubkey();
    let ix = env.pay_ix(&stranger, &m, &pilot, true);
    assert_err(env.stranger_send(ix), "DeadlineNotReached");

    env.warp(REVIEW_SECS);
    let ix = env.pay_ix(&stranger, &m, &pilot, true);
    env.stranger_send(ix).unwrap();
    assert_eq!(env.mission(&m).status, Status::Paid);
    assert_eq!(env.balance(&env.ata(&pilot)), 10 * ONE);

    // Un tercero no puede usar `approve` (solo el operador).
    let m2 = env.funded(11, Kind::QuickReport, 10 * ONE, creator);
    env.take(&m2, pilot).unwrap();
    env.submit(&m2).unwrap();
    let ix = env.pay_ix(&stranger, &m2, &pilot, false);
    assert_err(env.stranger_send(ix), "Unauthorized");
}

#[test]
fn refunds_are_proportional_and_once() {
    let mut env = Env::new();
    let (creator, pilot, d1, _) = keys();
    let stranger = env.stranger.pubkey();

    // Partial: base 6 + bono 4, se pagó la mitad → cada uno recupera la mitad de lo suyo.
    let m = env.funded(12, Kind::Mapping, 6 * ONE, creator);
    env.deposit(&m, 122, 4 * ONE, d1).unwrap();
    env.take(&m, pilot).unwrap();
    env.submit(&m).unwrap();
    env.approve(&m, &pilot).unwrap();
    assert_eq!(env.mission(&m).paid, 5 * ONE);
    env.warp(ORTHO_SECS);
    let ix = env.expire_ix(&m);
    env.stranger_send(ix).unwrap();

    let ix = env.refund_ix(&stranger, &m, 121, &creator);
    env.stranger_send(ix).unwrap();
    let ix = env.refund_ix(&stranger, &m, 122, &d1);
    env.stranger_send(ix).unwrap();
    assert_eq!(env.balance(&env.ata(&creator)), 3 * ONE);
    assert_eq!(env.balance(&env.ata(&d1)), 2 * ONE);
    let mm = env.mission(&m);
    assert_eq!(mm.funded, mm.paid + mm.refunded + env.balance(&vault_pda(&m)));

    let ix = env.refund_ix(&stranger, &m, 122, &d1);
    assert_err(env.stranger_send(ix), "AlreadySettled");

    // Nadie la tomó en 7 días: reembolso completo al creador y al donante.
    let m2 = env.funded(13, Kind::QuickReport, 10 * ONE, creator);
    env.deposit(&m2, 132, 3 * ONE, d1).unwrap();
    let ix = env.refund_ix(&stranger, &m2, 132, &d1);
    assert_err(env.stranger_send(ix), "InvalidState"); // todavía está disponible
    env.warp(TAKE_SECS);
    let ix = env.expire_ix(&m2);
    env.stranger_send(ix).unwrap();
    let ix = env.refund_ix(&stranger, &m2, 131, &creator);
    env.stranger_send(ix).unwrap();
    let ix = env.refund_ix(&stranger, &m2, 132, &d1);
    env.stranger_send(ix).unwrap();
    assert_eq!(env.balance(&env.ata(&creator)), 3 * ONE + 10 * ONE);
    assert_eq!(env.balance(&env.ata(&d1)), 2 * ONE + 3 * ONE);
    assert_eq!(env.balance(&vault_pda(&m2)), 0);
}

#[test]
fn deposit_guards() {
    let mut env = Env::new();
    let (creator, pilot, d1, _) = keys();
    let m = env.create(14, Kind::QuickReport, 10 * ONE, creator);

    assert_err(env.deposit(&m, 141, 11 * ONE, creator), "WrongBaseAmount");
    assert_err(env.deposit(&m, 141, 0, creator), "ZeroAmount");
    env.deposit(&m, 141, 10 * ONE, creator).unwrap();
    // El mismo donation_id no se puede registrar dos veces.
    assert!(env.deposit(&m, 141, 2 * ONE, d1).is_err());
    let ix = env.deposit_ix(&m, id(142), ONE, d1, Source::Reassigned);
    assert_err(env.op(ix), "InvalidSource");
    env.take(&m, pilot).unwrap();
    assert_err(env.deposit(&m, 143, ONE, pilot), "PilotCannotDonate");
    assert_eq!(env.mission(&m).funded, 10 * ONE);
}

#[test]
fn take_guards() {
    let mut env = Env::new();
    let (creator, pilot, _, _) = keys();
    let m = env.create(15, Kind::QuickReport, 10 * ONE, creator);
    assert_err(env.take(&m, pilot), "InvalidState"); // el creador todavía no pagó

    let m = env.funded(16, Kind::QuickReport, 10 * ONE, creator);
    assert_err(env.take(&m, creator), "PilotIsCreator");
    env.take(&m, pilot).unwrap();
    assert_err(env.take(&m, Keypair::new().pubkey()), "InvalidState"); // ya tomada
}

#[test]
fn funds_only_go_to_pilot_or_donor() {
    // V13 / SC-009
    let mut env = Env::new();
    let (creator, pilot, _, _) = keys();
    let thief = Keypair::new().pubkey();

    let m = env.funded(17, Kind::QuickReport, 10 * ONE, creator);
    env.take(&m, pilot).unwrap();
    env.submit(&m).unwrap();
    assert_err(env.approve(&m, &thief), "WrongPilot");

    let m2 = env.funded(18, Kind::QuickReport, 10 * ONE, creator);
    env.warp(TAKE_SECS);
    let ix = env.expire_ix(&m2);
    env.stranger_send(ix).unwrap();
    let stranger = env.stranger.pubkey();
    let ix = env.refund_ix(&stranger, &m2, 181, &thief);
    assert_err(env.stranger_send(ix), "WrongDonor");
    assert_eq!(env.balance(&env.ata(&thief)), 0);

    // Solo el operador puede crear misiones o depositar.
    let ix = env.create_ix(&stranger, id(19), Kind::QuickReport, ONE, creator, false, Durations::standard());
    assert_err(env.stranger_send(ix), "Unauthorized");
}

#[test]
fn durations_validation() {
    let mut env = Env::new();
    let creator = Keypair::new().pubkey();
    let op = env.operator.pubkey();
    let short = Durations { funding: 300, flight: 120, ortho: 180, review: 120, take: 600 };

    let ix = env.create_ix(&op, id(20), Kind::QuickReport, ONE, creator, false, short);
    assert_err(env.op(ix), "InvalidDurations");
    let tiny = Durations { take: 4, ..short };
    let ix = env.create_ix(&op, id(21), Kind::QuickReport, ONE, creator, true, tiny);
    assert_err(env.op(ix), "InvalidDurations");
    let ix = env.create_ix(&op, id(22), Kind::QuickReport, ONE, creator, true, short);
    env.op(ix).unwrap();
    let mm = env.mission(&mission_pda(id(22)));
    assert!(mm.demo);
    assert_eq!((mm.funding_deadline, mm.take_secs), (env.now() + 300, 600));
    let ix = env.create_ix(&op, id(23), Kind::QuickReport, 0, creator, false, Durations::standard());
    assert_err(env.op(ix), "ZeroAmount");
}

#[test]
fn reassign_adds_bonus_to_active_mission() {
    let mut env = Env::new();
    let (creator, pilot, d1, _) = keys();
    let from = env.funded(24, Kind::QuickReport, 4 * ONE, creator);
    env.deposit(&from, 242, 4 * ONE, d1).unwrap();
    env.warp(TAKE_SECS);
    let ix = env.expire_ix(&from);
    env.stranger_send(ix).unwrap();

    // Una misión que el creador no pagó todavía no recibe bonos.
    let unpaid = env.create(26, Kind::QuickReport, 4 * ONE, creator);
    let ix = env.reassign_ix(&from, 242, &unpaid, 1);
    assert_err(env.op(ix), "InvalidState");

    // El aporte no puede ir como bono a la misión que vuela el mismo donante.
    let flown = env.funded(20, Kind::QuickReport, 4 * ONE, creator);
    env.take(&flown, d1).unwrap();
    let ix = env.reassign_ix(&from, 242, &flown, 2);
    assert_err(env.op(ix), "PilotCannotDonate");

    let to = env.funded(25, Kind::QuickReport, 4 * ONE, creator);
    env.take(&to, pilot).unwrap();
    let ix = env.reassign_ix(&from, 242, &to, 3);
    env.op(ix).unwrap();
    let mm = env.mission(&to);
    assert_eq!((mm.status, mm.funded), (Status::InFlight, 8 * ONE));
    assert_eq!(env.balance(&vault_pda(&to)), 8 * ONE);
    assert_eq!(env.balance(&vault_pda(&from)), 4 * ONE); // queda la parte del creador
    assert_eq!(env.mission(&from).refunded, 4 * ONE);
}
