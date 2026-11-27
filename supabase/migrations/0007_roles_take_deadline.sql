-- Roles y "el creador paga, las donaciones son bono"
-- (docs/superpowers/specs/2026-11-27-roles-y-financiamiento-design.md).

-- creator: crea y revisa misiones. member: vuela y dona. NULL: todavía no eligió.
create type user_role as enum ('creator','member');
alter table profiles add column role user_role;

-- Espejo del plazo de toma (7 días) y momento en que el espejo vio la misión fallar
-- (funding_failed o partial): desde ahí corre la ventana para reasignar antes de la devolución automática.
alter table missions add column take_deadline timestamptz, add column failed_at timestamptz;

-- goal_usdc es el pago base; lo que pase de ahí es bono para el piloto.
create or replace view mission_balances as
  select id as mission_id,
         funded_usdc as donated_usdc,
         paid_usdc,
         refunded_usdc,
         funded_usdc - paid_usdc - refunded_usdc as retained_usdc,
         least(funded_usdc, goal_usdc) as base_usdc,
         greatest(funded_usdc - goal_usdc, 0) as bonus_usdc
  from missions;
