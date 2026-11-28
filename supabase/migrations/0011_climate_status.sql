-- Estado oficial de El Niño según los comunicados del ENFEN (docs/superpowers/specs/2026-11-28-landing-el-nino-design.md).
-- Lo escribe /api/cron/alerts (lib/firecrawl/enfen.ts); la portada muestra el más reciente.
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
