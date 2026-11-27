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
    timeout_milliseconds := 55000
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
