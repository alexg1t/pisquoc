-- /api/cron/alerts runs three Firecrawl extractions in a row and takes more than 55 s.
-- Match the longest route maxDuration (120 s) so pg_net waits for the answer instead of timing out.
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
revoke all on function public.call_app(text) from public, anon, authenticated;
