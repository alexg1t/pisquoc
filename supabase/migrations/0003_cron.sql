-- Reloj del sistema (constitución VI): pg_cron llama a la app con pg_net.
-- Antes de aplicar, guardar en Vault la URL pública y el secreto:
--   select vault.create_secret('https://TU-APP.vercel.app', 'app_url');
--   select vault.create_secret('<CRON_SECRET>', 'cron_secret');

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function call_app(path text) returns void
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
    timeout_milliseconds := 55000
  );
end $$;

select cron.schedule('pisquoc-tick', '* * * * *', $$ select call_app('/api/cron/tick') $$);
select cron.schedule('pisquoc-alerts', '7 * * * *', $$ select call_app('/api/cron/alerts') $$);
