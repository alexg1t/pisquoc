-- Fixes for Supabase advisor findings on 0001-0003.
-- pg_net must not live in public (lint 0014). It is not relocatable, so recreate it in extensions,
-- but only where an older 0003 put it in public. Elsewhere this is a no-op and the request queue is kept.
-- call_app() resolves net.http_post at runtime, so recreating the extension does not break it.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_net' and extnamespace = 'public'::regnamespace) then
    drop extension pg_net;
  end if;
end $$;
create extension if not exists pg_net with schema extensions;

-- Indexes for the foreign keys the app filters or joins on (lint 0001). The rest are left out on purpose.
create index if not exists deliveries_mission_idx on deliveries(mission_id);
create index if not exists delivery_files_delivery_idx on delivery_files(delivery_id);
create index if not exists missions_pilot_idx on missions(pilot_id);
create index if not exists missions_creator_idx on missions(creator_id);
create index if not exists mission_events_related_idx on mission_events(related_event_id);
