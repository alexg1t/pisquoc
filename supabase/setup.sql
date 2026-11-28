-- PisquOC: setup completo (migraciones 0001 a 0011 en su estado final). Sin secretos. Ejecutar una vez en el SQL Editor,
-- en lugar de las migraciones, nunca además de ellas. Luego: npx tsx scripts/set-cron-config.mts <url de la app>.

-- PisquOC: esquema (specs/001-pisquoc-mvp/data-model.md)
-- La tabla missions es un ESPEJO del programa onchain para la UI; status, montos y plazos
-- los escribe solo la sincronización desde la cadena (lib/solana/sync.ts).

create extension if not exists pgcrypto;

create type kyc_status as enum ('none','pending','approved','rejected','simulated_approved');
create type license_status as enum ('none','pending','verified','rejected');
create type mission_type as enum ('quick_report','mapping');
create type mission_status as enum (
  'funding','available','in_flight','in_review','processing_ortho','in_review_ortho',
  'paid','partial','funding_failed'
);
create type mission_part as enum ('single','raw','ortho');
create type review_status as enum ('pending','approved','auto_approved','rejected');
create type file_kind as enum ('photo','video','raw_image','ortho_image','report');
create type event_type as enum (
  'donation','take','delivery','approval','auto_approval','rejection','expiry','refund',
  'reassignment','excess_refund','withdrawal_simulated'
);
create type event_status as enum ('pending','sending','confirmed','failed','offchain');
create type alert_source as enum ('senamhi','indeci','cenepred');
create type alert_timing as enum ('forecast','occurred');

create table profiles (
  id uuid primary key default gen_random_uuid(),
  pollar_user_id text unique not null,
  display_name text,
  email text,
  solana_address text not null,
  kyc_status kyc_status not null default 'none',
  license_status license_status not null default 'none',
  license_file_path text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table alerts (
  id uuid primary key default gen_random_uuid(),
  source alert_source not null,
  hazard text not null,
  timing alert_timing not null,
  department text,
  province text,
  district text,
  ubigeo text,
  lat double precision,
  lng double precision,
  issued_at timestamptz,
  fetched_at timestamptz not null default now(),
  url text not null,
  raw jsonb not null default '{}'::jsonb,
  unique nulls not distinct (source, url, hazard, ubigeo)
);

create table missions (
  id uuid primary key default gen_random_uuid(),
  onchain_address text unique not null,
  vault_address text not null,
  creator_id uuid not null references profiles(id),
  type mission_type not null,
  title text not null check (length(title) between 3 and 120),
  description text not null default '' check (length(description) <= 4000),
  area jsonb not null,
  hectares numeric(10,2) not null check (hectares > 0),
  altitude_m int check (altitude_m between 20 and 120),
  overlap_front_pct int check (overlap_front_pct between 50 and 90),
  overlap_side_pct int check (overlap_side_pct between 50 and 90),
  goal_usdc bigint not null check (goal_usdc > 0),
  requires_license boolean not null default false,
  demo boolean not null default false,
  alert_id uuid references alerts(id),
  -- espejo de la cadena
  status mission_status not null default 'funding',
  pilot_id uuid references profiles(id),
  current_part mission_part,
  reject_count int not null default 0,
  funded_usdc bigint not null default 0,
  paid_usdc bigint not null default 0,
  refunded_usdc bigint not null default 0,
  funding_deadline timestamptz,
  flight_deadline timestamptz,
  ortho_deadline timestamptz,
  review_deadline timestamptz,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint creator_is_not_pilot check (pilot_id is null or pilot_id <> creator_id),
  constraint mapping_has_flight_params check (
    type <> 'mapping' or (altitude_m is not null and overlap_front_pct is not null and overlap_side_pct is not null)
  )
);
create index missions_status_idx on missions(status);

create table deliveries (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references missions(id) on delete cascade,
  pilot_id uuid not null references profiles(id),
  part mission_part not null,
  attempt int not null check (attempt in (1,2)),
  note text not null default '',
  manifest_sha256 text not null,
  ortho_bounds jsonb,
  ortho_captured_on date,
  review_status review_status not null default 'pending',
  reject_reason text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  -- Sin UNIQUE en attempt: un piloto nuevo (tras vencimiento o doble rechazo) empieza en 1.
  -- El programa impone el máximo de un reenvío (reject_count).
  constraint single_needs_note check (part <> 'single' or length(note) > 0),
  constraint ortho_needs_bounds check (part <> 'ortho' or ortho_bounds is not null),
  constraint rejected_needs_reason check (review_status <> 'rejected' or length(coalesce(reject_reason,'')) > 0)
);

create table delivery_files (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references deliveries(id) on delete cascade,
  kind file_kind not null,
  storage_path text not null,
  mime text not null,
  size_bytes bigint not null check (size_bytes > 0),
  sha256 text not null check (length(sha256) = 64)
);

create table mission_events (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references missions(id) on delete cascade,
  type event_type not null,
  instruction text,
  actor_id uuid references profiles(id),               -- NULL = sistema o cranker externo
  amount_usdc bigint,
  related_event_id uuid references mission_events(id),
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text unique not null,
  status event_status not null default 'pending',
  tx_signature text,
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index mission_events_mission_idx on mission_events(mission_id, created_at);
create index mission_events_outbox_idx on mission_events(status) where status in ('pending','failed','sending');

create table follows (
  profile_id uuid not null references profiles(id) on delete cascade,
  mission_id uuid not null references missions(id) on delete cascade,
  primary key (profile_id, mission_id)
);

create or replace function touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger missions_touch before update on missions for each row execute function touch_updated_at();

-- Vistas, RLS y Storage (research R3). Todas las escrituras van por route handlers con la
-- service role; el cliente (anon) solo lee lo público.

create view mission_balances as
  select id as mission_id,
         funded_usdc as donated_usdc,
         paid_usdc,
         refunded_usdc,
         funded_usdc - paid_usdc - refunded_usdc as retained_usdc
  from missions;

-- on_time_pct por MISIÓN (data-model.md, pilot_stats.on_time_pct)
create view pilot_stats as
  with delivered as (
    select d.pilot_id, d.mission_id
    from deliveries d
    where d.attempt = 1 and d.part in ('single','raw')
    group by d.pilot_id, d.mission_id
  ),
  expired as (
    select (e.payload->>'pilot_id')::uuid as pilot_id, count(*) as n
    from mission_events e
    where e.type = 'expiry' and e.payload->>'expired_from' = 'in_flight' and e.payload ? 'pilot_id'
    group by 1
  ),
  done as (
    select m.pilot_id, count(*) as flights, sum(m.hectares) as hectares
    from missions m where m.status in ('paid','partial') and m.pilot_id is not null
    group by m.pilot_id
  )
  select p.id as profile_id,
         coalesce(dn.flights, 0) as flights,
         coalesce(dn.hectares, 0) as hectares,
         case when coalesce(dl.n,0) + coalesce(ex.n,0) = 0 then null
              else round(100.0 * coalesce(dl.n,0) / (coalesce(dl.n,0) + coalesce(ex.n,0))) end as on_time_pct
  from profiles p
  left join done dn on dn.pilot_id = p.id
  left join (select pilot_id, count(*) as n from delivered group by pilot_id) dl on dl.pilot_id = p.id
  left join expired ex on ex.pilot_id = p.id;

create view public_profiles as
  select p.id, p.display_name, p.license_status, s.flights, s.hectares, s.on_time_pct
  from profiles p left join pilot_stats s on s.profile_id = p.id;

-- Vistas en modo definer A PROPÓSITO (sin security_invoker): exponen solo columnas públicas de
-- tablas que el cliente no puede leer directamente (profiles). Se acepta el aviso del linter.
grant select on mission_balances, pilot_stats, public_profiles to anon, authenticated;

alter table profiles enable row level security;
alter table missions enable row level security;
alter table deliveries enable row level security;
alter table delivery_files enable row level security;
alter table mission_events enable row level security;
alter table alerts enable row level security;
alter table follows enable row level security;

create policy "lectura publica" on missions for select to anon, authenticated using (true);
create policy "lectura publica" on deliveries for select to anon, authenticated using (true);
create policy "lectura publica" on delivery_files for select to anon, authenticated using (true);
create policy "lectura publica" on mission_events for select to anon, authenticated using (true);
create policy "lectura publica" on alerts for select to anon, authenticated using (true);
-- profiles y follows: deny-all intencional (sin políticas); solo la service role.

insert into storage.buckets (id, name, public, file_size_limit)
values ('deliveries', 'deliveries', true, 52428800),
       ('licenses', 'licenses', false, 10485760)
on conflict (id) do nothing;
-- Sin políticas de escritura en storage.objects: las subidas usan URLs firmadas que emite el servidor.

-- Reloj del sistema (constitución VI): pg_cron llama a la app con pg_net.
-- La URL y el secreto viven en Vault. Se cargan con set_cron_config(url, secret), que solo puede
-- ejecutar la service role (desde el servidor, por la API). Así el secreto nunca pasa por el SQL Editor.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function public.call_app(path text) returns void
language plpgsql security definer set search_path = public, extensions, vault as $$
declare
  base text := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret');
begin
  if base is null or secret is null then return; end if;
  perform net.http_post(
    url := base || path,
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-secret', secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
end $$;

create or replace function public.set_cron_config(p_url text, p_secret text) returns void
language plpgsql security definer set search_path = public, vault as $$
declare sid uuid;
begin
  select s.id into sid from vault.secrets s where s.name = 'app_url';
  if sid is null then perform vault.create_secret(p_url, 'app_url'); else perform vault.update_secret(sid, p_url); end if;
  select s.id into sid from vault.secrets s where s.name = 'cron_secret';
  if sid is null then perform vault.create_secret(p_secret, 'cron_secret'); else perform vault.update_secret(sid, p_secret); end if;
end $$;

-- Ninguna de las dos funciones se expone a anon/authenticated por la API.
revoke all on function public.call_app(text) from public, anon, authenticated;
revoke all on function public.set_cron_config(text, text) from public, anon, authenticated;
grant execute on function public.set_cron_config(text, text) to service_role;

select cron.schedule('pisquoc-tick', '* * * * *', $$ select public.call_app('/api/cron/tick') $$);
select cron.schedule('pisquoc-alerts', '7 * * * *', $$ select public.call_app('/api/cron/alerts') $$);

-- Indexes for the foreign keys the app filters or joins on (0004).
create index if not exists deliveries_mission_idx on deliveries(mission_id);
create index if not exists delivery_files_delivery_idx on delivery_files(delivery_id);
create index if not exists missions_pilot_idx on missions(pilot_id);
create index if not exists missions_creator_idx on missions(creator_id);
create index if not exists mission_events_related_idx on mission_events(related_event_id);

-- Explicit grants (0005). New projects do not grant table privileges to the API roles by default.
grant select, insert, update, delete on all tables in schema public to service_role;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;
grant select on missions, deliveries, delivery_files, mission_events, alerts to anon, authenticated;

-- 0007: roles y "el creador paga, las donaciones son bono"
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

-- 0008_outbox_sending_at.sql
alter table mission_events add column sending_at timestamptz;

-- 0009_drones.sql
alter table profiles add column drones text[] not null default '{}';
alter table missions add column allowed_drones text[], add column pilot_drone text;

-- 0010_takeoff_points.sql
alter table missions add column takeoff_points jsonb not null default '[]';

-- 0011_climate_status.sql
create table climate_status (
  number text primary key,              -- '20-2026'
  issued_on date not null,
  status text not null,                 -- 'Alerta de El Niño Costero'
  summary_es text not null,
  summary_en text not null,
  next_on date,
  url text not null,
  checked_at timestamptz not null default now()
);
create index climate_status_issued_on on climate_status (issued_on desc);

alter table climate_status enable row level security;
create policy "lectura publica" on climate_status for select to anon, authenticated using (true);
grant select on climate_status to anon, authenticated;

-- Semilla: para que la franja nunca salga vacía antes de la primera lectura.
insert into climate_status (number, issued_on, status, summary_es, summary_en, next_on, url) values (
  '20-2026', '2026-11-13', 'Alerta de El Niño Costero',
  'El Niño costero continuaría hasta inicios de invierno de 2027 con magnitud extraordinaria hasta febrero de 2027, esperándose lluvias por encima de lo normal hasta enero de 2027.',
  'Coastal El Niño would continue until early winter of 2027 with extraordinary magnitude until February 2027, with above-normal rainfall expected until January 2027.',
  '2026-11-30', 'https://enfen.imarpe.gob.pe/comunicados/'
) on conflict (number) do nothing;
