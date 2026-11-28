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
