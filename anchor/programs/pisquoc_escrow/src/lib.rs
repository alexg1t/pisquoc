//! PisquOC escrow: misiones de dron para GRD. El creador paga el vuelo completo (pago base) y las
//! donaciones suman un bono para el piloto.
//!
//! Garantías (ver specs/001-pisquoc-mvp/contracts/program.md):
//! - Los fondos de cada misión viven en una bóveda PDA y solo salen hacia el piloto asignado
//!   o de vuelta a los donantes registrados (o a otra bóveda PisquOC en `reassign`).
//! - Los plazos se imponen con el `Clock`; los vencimientos, la auto-aprobación y los
//!   reembolsos son permissionless.
//! - El operador (servidor) firma en nombre de los usuarios Pollar, pero no puede saltarse
//!   las transiciones ni elegir otro destino para el dinero.

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

declare_id!("TLapaKt4y8UceChjqdrcSjruB13jA7feSqnN5MaBbxw");

pub const FUNDING_SECS: i64 = 3_600; // 1 h para que llegue el pago base del creador
pub const FLIGHT_SECS: i64 = 43_200; // 12 h
pub const ORTHO_SECS: i64 = 172_800; // 48 h
pub const REVIEW_SECS: i64 = 259_200; // 72 h
pub const TAKE_SECS: i64 = 604_800; // 7 días para que un piloto tome la misión
pub const DEMO_MIN_SECS: i64 = 5;

#[program]
pub mod pisquoc_escrow {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>, operator: Pubkey) -> Result<()> {
        let config = &mut ctx.accounts.config;
        config.admin = ctx.accounts.admin.key();
        config.operator = operator;
        config.usdc_mint = ctx.accounts.usdc_mint.key();
        config.bump = ctx.bumps.config;
        Ok(())
    }

    pub fn create_mission(
        ctx: Context<CreateMission>,
        mission_id: [u8; 16],
        kind: Kind,
        goal: u64,
        creator: Pubkey,
        demo: bool,
        durations: Durations,
    ) -> Result<()> {
        require!(goal > 0, PisquocError::ZeroAmount);
        durations.validate(demo)?;
        let now = Clock::get()?.unix_timestamp;

        let m = &mut ctx.accounts.mission;
        m.mission_id = mission_id;
        m.creator = creator;
        m.kind = kind;
        m.status = Status::Funding;
        m.part = Part::Single;
        m.goal = goal;
        m.funded = 0;
        m.paid = 0;
        m.refunded = 0;
        m.pilot = Pubkey::default();
        m.reject_count = 0;
        m.funding_deadline = add(now, durations.funding)?;
        m.flight_deadline = 0;
        m.ortho_deadline = 0;
        m.review_deadline = 0;
        m.flight_secs = durations.flight;
        m.ortho_secs = durations.ortho;
        m.review_secs = durations.review;
        m.take_deadline = 0;
        m.take_secs = durations.take;
        m.raw_hash = [0; 32];
        m.final_hash = [0; 32];
        m.demo = demo;
        m.bump = ctx.bumps.mission;
        m.vault_bump = ctx.bumps.vault;

        emit!(MissionCreated { mission: m.key(), goal, demo });
        Ok(())
    }

    pub fn deposit(
        ctx: Context<Deposit>,
        donation_id: [u8; 16],
        amount: u64,
        donor: Pubkey,
        source: Source,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &ctx.accounts.mission;
        require!(amount > 0, PisquocError::ZeroAmount);
        require!(source != Source::Reassigned, PisquocError::InvalidSource);
        let is_base = match m.status {
            // Pago base: exacto y dentro de la ventana. Que lo pague el creador lo controla el servidor
            // (en el pago simulado de la demo el `donor` es el operador).
            Status::Funding => {
                require!(now < m.funding_deadline, PisquocError::DeadlinePassed);
                require!(amount == m.goal, PisquocError::WrongBaseAmount);
                true
            }
            // Bono para el piloto: sin tope, nunca del propio piloto.
            s if bonus_open(s) => {
                require!(donor != m.pilot, PisquocError::PilotCannotDonate);
                false
            }
            _ => return err!(PisquocError::InvalidState),
        };

        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.operator_token.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.operator.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.usdc_mint.decimals,
        )?;

        let d = &mut ctx.accounts.donation;
        d.mission = ctx.accounts.mission.key();
        d.donation_id = donation_id;
        d.donor = donor;
        d.amount = amount;
        d.source = source;
        d.settled = false;
        d.bump = ctx.bumps.donation;

        let m = &mut ctx.accounts.mission;
        m.funded = m.funded.checked_add(amount).ok_or(PisquocError::MathOverflow)?;
        if is_base {
            m.status = Status::Available;
            m.take_deadline = add(now, m.take_secs)?;
        }

        emit!(Deposited {
            mission: m.key(),
            donation: ctx.accounts.donation.key(),
            donor,
            amount,
            source,
        });
        Ok(())
    }

    pub fn take(ctx: Context<OperatorMission>, pilot: Pubkey) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.mission;
        require!(m.status == Status::Available, PisquocError::InvalidState);
        require!(pilot != Pubkey::default(), PisquocError::WrongPilot);
        require!(pilot != m.creator, PisquocError::PilotIsCreator);

        m.pilot = pilot;
        m.part = match m.kind {
            Kind::QuickReport => Part::Single,
            Kind::Mapping => Part::Raw,
        };
        m.reject_count = 0;
        m.flight_deadline = add(now, m.flight_secs)?;
        m.status = Status::InFlight;

        emit!(Taken { mission: m.key(), pilot });
        Ok(())
    }

    pub fn submit_delivery(ctx: Context<OperatorMission>, hash: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.mission;
        match m.status {
            Status::InFlight => {
                require!(now < m.flight_deadline, PisquocError::DeadlinePassed);
                if m.part == Part::Raw {
                    m.raw_hash = hash;
                } else {
                    m.final_hash = hash;
                }
                m.status = Status::InReview;
            }
            Status::ProcessingOrtho => {
                require!(now < m.ortho_deadline, PisquocError::DeadlinePassed);
                m.final_hash = hash;
                m.status = Status::InReviewOrtho;
            }
            _ => return err!(PisquocError::InvalidState),
        }
        m.review_deadline = add(now, m.review_secs)?;

        emit!(Delivered { mission: m.key(), part: m.part, hash });
        Ok(())
    }

    /// El operador aprueba en nombre del creador. Paga al piloto en la misma instrucción.
    pub fn approve(ctx: Context<PayPilot>) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.payer.key(),
            ctx.accounts.config.operator,
            PisquocError::Unauthorized
        );
        pay_pilot(ctx, false)
    }

    /// Permissionless: cualquiera la ejecuta cuando venció el plazo de revisión.
    pub fn crank_auto_approve(ctx: Context<PayPilot>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(
            now >= ctx.accounts.mission.review_deadline,
            PisquocError::DeadlineNotReached
        );
        pay_pilot(ctx, true)
    }

    pub fn reject(ctx: Context<OperatorMission>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.mission;
        match (m.status, m.reject_count) {
            // Primer rechazo: el piloto tiene un plazo completo para reenviar.
            (Status::InReview, 0) => {
                m.status = Status::InFlight;
                m.reject_count = 1;
                m.flight_deadline = add(now, m.flight_secs)?;
            }
            (Status::InReview, _) => {
                m.status = Status::Available;
                m.pilot = Pubkey::default();
                m.reject_count = 0;
                m.take_deadline = add(now, m.take_secs)?;
            }
            (Status::InReviewOrtho, 0) => {
                m.status = Status::ProcessingOrtho;
                m.reject_count = 1;
                m.ortho_deadline = add(now, m.ortho_secs)?;
            }
            (Status::InReviewOrtho, _) => {
                m.status = Status::Partial;
            }
            _ => return err!(PisquocError::InvalidState),
        }

        emit!(Rejected { mission: m.key(), reject_count: m.reject_count, status: m.status });
        Ok(())
    }

    /// Permissionless: aplica los vencimientos del pago base, la toma, el vuelo y el ortomosaico.
    pub fn crank_expire(ctx: Context<CrankExpire>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.mission;
        let from = m.status;
        match m.status {
            Status::Funding if now >= m.funding_deadline && m.funded < m.goal => {
                m.status = Status::FundingFailed;
            }
            // Nadie la tomó a tiempo: mismo estado de falla, así `refund` y `reassign` sirven igual.
            Status::Available if now >= m.take_deadline => {
                m.status = Status::FundingFailed;
            }
            Status::InFlight if now >= m.flight_deadline => {
                m.status = Status::Available;
                m.pilot = Pubkey::default();
                m.reject_count = 0;
                m.take_deadline = add(now, m.take_secs)?;
            }
            Status::ProcessingOrtho if now >= m.ortho_deadline => {
                m.status = Status::Partial;
            }
            _ => return err!(PisquocError::NothingToExpire),
        }

        emit!(Expired { mission: m.key(), from });
        Ok(())
    }

    /// Permissionless: devuelve al donante registrado su parte de lo retenido.
    pub fn refund(ctx: Context<Refund>) -> Result<()> {
        let m = &ctx.accounts.mission;
        require!(
            matches!(m.status, Status::FundingFailed | Status::Partial),
            PisquocError::InvalidState
        );
        require!(!ctx.accounts.donation.settled, PisquocError::AlreadySettled);
        let share = proportional_share(ctx.accounts.donation.amount, m.funded, m.paid)?;

        if share > 0 {
            let seeds: &[&[u8]] = &[b"mission", m.mission_id.as_ref(), &[m.bump]];
            token::transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.key(),
                    TransferChecked {
                        from: ctx.accounts.vault.to_account_info(),
                        mint: ctx.accounts.usdc_mint.to_account_info(),
                        to: ctx.accounts.donor_token.to_account_info(),
                        authority: ctx.accounts.mission.to_account_info(),
                    },
                    &[seeds],
                ),
                share,
                ctx.accounts.usdc_mint.decimals,
            )?;
        }

        let m = &mut ctx.accounts.mission;
        m.refunded = m.refunded.checked_add(share).ok_or(PisquocError::MathOverflow)?;
        ctx.accounts.donation.settled = true;

        emit!(Refunded {
            mission: m.key(),
            donation: ctx.accounts.donation.key(),
            donor: ctx.accounts.donation.donor,
            amount: share,
        });
        Ok(())
    }

    /// El operador mueve, por pedido del donante, su parte retenida a otra misión activa, como bono.
    pub fn reassign(ctx: Context<Reassign>, new_donation_id: [u8; 16]) -> Result<()> {
        let from = &ctx.accounts.mission;
        let to = &ctx.accounts.target_mission;
        require!(
            matches!(from.status, Status::FundingFailed | Status::Partial),
            PisquocError::InvalidState
        );
        require!(!ctx.accounts.donation.settled, PisquocError::AlreadySettled);
        require!(bonus_open(to.status), PisquocError::InvalidState);
        require!(ctx.accounts.donation.donor != to.pilot, PisquocError::PilotCannotDonate);
        let share = proportional_share(ctx.accounts.donation.amount, from.funded, from.paid)?;
        require!(share > 0, PisquocError::ZeroAmount);

        let seeds: &[&[u8]] = &[b"mission", from.mission_id.as_ref(), &[from.bump]];
        token::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.vault.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.target_vault.to_account_info(),
                    authority: ctx.accounts.mission.to_account_info(),
                },
                &[seeds],
            ),
            share,
            ctx.accounts.usdc_mint.decimals,
        )?;

        let donor = ctx.accounts.donation.donor;
        ctx.accounts.donation.settled = true;
        let from = &mut ctx.accounts.mission;
        from.refunded = from.refunded.checked_add(share).ok_or(PisquocError::MathOverflow)?;

        let nd = &mut ctx.accounts.new_donation;
        nd.mission = ctx.accounts.target_mission.key();
        nd.donation_id = new_donation_id;
        nd.donor = donor;
        nd.amount = share;
        nd.source = Source::Reassigned;
        nd.settled = false;
        nd.bump = ctx.bumps.new_donation;

        let to = &mut ctx.accounts.target_mission;
        to.funded = to.funded.checked_add(share).ok_or(PisquocError::MathOverflow)?;

        emit!(Reassigned {
            from: ctx.accounts.mission.key(),
            to: to.key(),
            donation: ctx.accounts.donation.key(),
            amount: share,
        });
        Ok(())
    }
}

// ---------------------------------------------------------------------------------------------
// Lógica compartida

/// Estados en que la misión acepta bonos: desde que está pagada hasta la aprobación final.
fn bonus_open(s: Status) -> bool {
    matches!(
        s,
        Status::Available | Status::InFlight | Status::InReview | Status::ProcessingOrtho | Status::InReviewOrtho
    )
}

fn add(now: i64, secs: i64) -> Result<i64> {
    now.checked_add(secs).ok_or(error!(PisquocError::MathOverflow))
}

/// `amount × (funded − paid) / funded`, en u128. El polvo de redondeo queda en la bóveda.
pub fn proportional_share(amount: u64, funded: u64, paid: u64) -> Result<u64> {
    if funded == 0 {
        return Ok(0);
    }
    let retained = funded.checked_sub(paid).ok_or(PisquocError::MathOverflow)?;
    let share = (amount as u128)
        .checked_mul(retained as u128)
        .ok_or(PisquocError::MathOverflow)?
        / funded as u128;
    u64::try_from(share).map_err(|_| error!(PisquocError::MathOverflow))
}

fn pay_pilot(ctx: Context<PayPilot>, auto: bool) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &ctx.accounts.mission;
    require!(
        matches!(m.status, Status::InReview | Status::InReviewOrtho),
        PisquocError::InvalidState
    );
    let part = m.part;
    let amount = match part {
        Part::Raw => m.funded / 2,
        Part::Single | Part::Ortho => m.funded.checked_sub(m.paid).ok_or(PisquocError::MathOverflow)?,
    };

    let seeds: &[&[u8]] = &[b"mission", m.mission_id.as_ref(), &[m.bump]];
    token::transfer_checked(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.vault.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.pilot_token.to_account_info(),
                authority: ctx.accounts.mission.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        ctx.accounts.usdc_mint.decimals,
    )?;

    let m = &mut ctx.accounts.mission;
    m.paid = m.paid.checked_add(amount).ok_or(PisquocError::MathOverflow)?;
    match part {
        Part::Raw => {
            m.status = Status::ProcessingOrtho;
            m.part = Part::Ortho;
            m.reject_count = 0;
            // El plazo del ortomosaico corre desde la aprobación de las crudas.
            m.ortho_deadline = add(now, m.ortho_secs)?;
        }
        Part::Single | Part::Ortho => m.status = Status::Paid,
    }

    emit!(Approved { mission: m.key(), pilot: m.pilot, amount, part, auto });
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Estado

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub operator: Pubkey,
    pub usdc_mint: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Mission {
    pub mission_id: [u8; 16],
    pub creator: Pubkey,
    pub kind: Kind,
    pub status: Status,
    pub part: Part,
    pub goal: u64,
    pub funded: u64,
    pub paid: u64,
    pub refunded: u64,
    pub pilot: Pubkey,
    pub reject_count: u8,
    pub funding_deadline: i64,
    pub flight_deadline: i64,
    pub ortho_deadline: i64,
    pub review_deadline: i64,
    pub flight_secs: i64,
    pub ortho_secs: i64,
    pub review_secs: i64,
    pub take_deadline: i64,
    pub take_secs: i64,
    pub raw_hash: [u8; 32],
    pub final_hash: [u8; 32],
    pub demo: bool,
    pub bump: u8,
    pub vault_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Donation {
    pub mission: Pubkey,
    pub donation_id: [u8; 16],
    pub donor: Pubkey,
    pub amount: u64,
    pub source: Source,
    pub settled: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum Kind {
    QuickReport,
    Mapping,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum Status {
    Funding,
    Available,
    InFlight,
    InReview,
    ProcessingOrtho,
    InReviewOrtho,
    Paid,
    Partial,
    FundingFailed,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum Part {
    Single,
    Raw,
    Ortho,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum Source {
    Pollar,
    Simulated,
    Reassigned,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug)]
pub struct Durations {
    pub funding: i64,
    pub flight: i64,
    pub ortho: i64,
    pub review: i64,
    pub take: i64,
}

impl Durations {
    pub fn standard() -> Self {
        Self { funding: FUNDING_SECS, flight: FLIGHT_SECS, ortho: ORTHO_SECS, review: REVIEW_SECS, take: TAKE_SECS }
    }

    fn validate(&self, demo: bool) -> Result<()> {
        let all = [self.funding, self.flight, self.ortho, self.review, self.take];
        if demo {
            require!(all.iter().all(|s| *s >= DEMO_MIN_SECS), PisquocError::InvalidDurations);
        } else {
            let std = Self::standard();
            require!(
                all == [std.funding, std.flight, std.ortho, std.review, std.take],
                PisquocError::InvalidDurations
            );
        }
        Ok(())
    }
}

// ---------------------------------------------------------------------------------------------
// Cuentas

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Box<Account<'info, Config>>,
    pub usdc_mint: Box<Account<'info, Mint>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(mission_id: [u8; 16])]
pub struct CreateMission<'info> {
    #[account(mut, address = config.operator @ PisquocError::Unauthorized)]
    pub operator: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(
        init,
        payer = operator,
        space = 8 + Mission::INIT_SPACE,
        seeds = [b"mission", mission_id.as_ref()],
        bump
    )]
    pub mission: Box<Account<'info, Mission>>,
    #[account(
        init,
        payer = operator,
        seeds = [b"vault", mission.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = mission
    )]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(donation_id: [u8; 16])]
pub struct Deposit<'info> {
    #[account(mut, address = config.operator @ PisquocError::Unauthorized)]
    pub operator: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"mission", mission.mission_id.as_ref()], bump = mission.bump)]
    pub mission: Box<Account<'info, Mission>>,
    #[account(
        mut,
        seeds = [b"vault", mission.key().as_ref()],
        bump = mission.vault_bump,
        token::mint = usdc_mint,
        token::authority = mission
    )]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = usdc_mint, token::authority = operator)]
    pub operator_token: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = operator,
        space = 8 + Donation::INIT_SPACE,
        seeds = [b"donation", mission.key().as_ref(), donation_id.as_ref()],
        bump
    )]
    pub donation: Box<Account<'info, Donation>>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

/// take, submit_delivery y reject: solo el operador, sin movimiento de fondos.
#[derive(Accounts)]
pub struct OperatorMission<'info> {
    #[account(address = config.operator @ PisquocError::Unauthorized)]
    pub operator: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"mission", mission.mission_id.as_ref()], bump = mission.bump)]
    pub mission: Box<Account<'info, Mission>>,
}

/// approve (payer = operador) y crank_auto_approve (payer = cualquiera).
#[derive(Accounts)]
pub struct PayPilot<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"mission", mission.mission_id.as_ref()], bump = mission.bump)]
    pub mission: Box<Account<'info, Mission>>,
    #[account(
        mut,
        seeds = [b"vault", mission.key().as_ref()],
        bump = mission.vault_bump,
        token::mint = usdc_mint,
        token::authority = mission
    )]
    pub vault: Box<Account<'info, TokenAccount>>,
    /// CHECK: solo se usa como owner de la ATA; debe ser el piloto asignado.
    #[account(address = mission.pilot @ PisquocError::WrongPilot)]
    pub pilot: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = usdc_mint,
        associated_token::authority = pilot
    )]
    pub pilot_token: Box<Account<'info, TokenAccount>>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CrankExpire<'info> {
    #[account(mut, seeds = [b"mission", mission.mission_id.as_ref()], bump = mission.bump)]
    pub mission: Box<Account<'info, Mission>>,
}

#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"mission", mission.mission_id.as_ref()], bump = mission.bump)]
    pub mission: Box<Account<'info, Mission>>,
    #[account(
        mut,
        seeds = [b"vault", mission.key().as_ref()],
        bump = mission.vault_bump,
        token::mint = usdc_mint,
        token::authority = mission
    )]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [b"donation", mission.key().as_ref(), donation.donation_id.as_ref()],
        bump = donation.bump,
        has_one = mission
    )]
    pub donation: Box<Account<'info, Donation>>,
    /// CHECK: solo se usa como owner de la ATA; debe ser el donante registrado.
    #[account(address = donation.donor @ PisquocError::WrongDonor)]
    pub donor: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = usdc_mint,
        associated_token::authority = donor
    )]
    pub donor_token: Box<Account<'info, TokenAccount>>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(new_donation_id: [u8; 16])]
pub struct Reassign<'info> {
    #[account(mut, address = config.operator @ PisquocError::Unauthorized)]
    pub operator: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [b"mission", mission.mission_id.as_ref()], bump = mission.bump)]
    pub mission: Box<Account<'info, Mission>>,
    #[account(
        mut,
        seeds = [b"vault", mission.key().as_ref()],
        bump = mission.vault_bump,
        token::mint = usdc_mint,
        token::authority = mission
    )]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [b"donation", mission.key().as_ref(), donation.donation_id.as_ref()],
        bump = donation.bump,
        has_one = mission
    )]
    pub donation: Box<Account<'info, Donation>>,
    #[account(
        mut,
        seeds = [b"mission", target_mission.mission_id.as_ref()],
        bump = target_mission.bump,
        constraint = target_mission.key() != mission.key() @ PisquocError::InvalidState
    )]
    pub target_mission: Box<Account<'info, Mission>>,
    #[account(
        mut,
        seeds = [b"vault", target_mission.key().as_ref()],
        bump = target_mission.vault_bump,
        token::mint = usdc_mint,
        token::authority = target_mission
    )]
    pub target_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = operator,
        space = 8 + Donation::INIT_SPACE,
        seeds = [b"donation", target_mission.key().as_ref(), new_donation_id.as_ref()],
        bump
    )]
    pub new_donation: Box<Account<'info, Donation>>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

// ---------------------------------------------------------------------------------------------
// Eventos y errores

#[event]
pub struct MissionCreated {
    pub mission: Pubkey,
    pub goal: u64,
    pub demo: bool,
}

#[event]
pub struct Deposited {
    pub mission: Pubkey,
    pub donation: Pubkey,
    pub donor: Pubkey,
    pub amount: u64,
    pub source: Source,
}

#[event]
pub struct Taken {
    pub mission: Pubkey,
    pub pilot: Pubkey,
}

#[event]
pub struct Delivered {
    pub mission: Pubkey,
    pub part: Part,
    pub hash: [u8; 32],
}

#[event]
pub struct Approved {
    pub mission: Pubkey,
    pub pilot: Pubkey,
    pub amount: u64,
    pub part: Part,
    pub auto: bool,
}

#[event]
pub struct Rejected {
    pub mission: Pubkey,
    pub reject_count: u8,
    pub status: Status,
}

#[event]
pub struct Expired {
    pub mission: Pubkey,
    pub from: Status,
}

#[event]
pub struct Refunded {
    pub mission: Pubkey,
    pub donation: Pubkey,
    pub donor: Pubkey,
    pub amount: u64,
}

#[event]
pub struct Reassigned {
    pub from: Pubkey,
    pub to: Pubkey,
    pub donation: Pubkey,
    pub amount: u64,
}

#[error_code]
pub enum PisquocError {
    #[msg("Firmante no autorizado")]
    Unauthorized,
    #[msg("La misión no está en un estado que permita esta acción")]
    InvalidState,
    #[msg("El plazo ya venció")]
    DeadlinePassed,
    #[msg("El plazo todavía no vence")]
    DeadlineNotReached,
    #[msg("No hay ningún plazo vencido que aplicar")]
    NothingToExpire,
    #[msg("El monto debe ser mayor que cero")]
    ZeroAmount,
    #[msg("El monto excede lo que falta para la meta")]
    ExceedsRemaining, // ya no se usa; se conserva para no mover los códigos de error
    #[msg("El creador no puede ser el piloto")]
    PilotIsCreator,
    #[msg("La cuenta no es la del piloto asignado")]
    WrongPilot,
    #[msg("La cuenta no es la del donante registrado")]
    WrongDonor,
    #[msg("La donación ya fue liquidada")]
    AlreadySettled,
    #[msg("Duraciones de plazos inválidas")]
    InvalidDurations,
    #[msg("Origen de donación inválido")]
    InvalidSource,
    #[msg("Desbordamiento aritmético")]
    MathOverflow,
    #[msg("El pago base debe ser exactamente el monto de la misión")]
    WrongBaseAmount,
    #[msg("El piloto no puede sumar un bono a su propia misión")]
    PilotCannotDonate,
}
