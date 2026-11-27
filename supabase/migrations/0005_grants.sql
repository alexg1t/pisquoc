-- Explicit grants. New Supabase projects no longer grant table privileges to the API roles by
-- default (postgres default ACL gives anon/authenticated/service_role only Dxtm), so every query
-- failed with "permission denied". RLS still applies on top of these grants.

-- Server (route handlers) uses the service role for every write.
grant select, insert, update, delete on all tables in schema public to service_role;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;

-- Public reads: only the tables with a "lectura publica" policy. profiles and follows stay closed.
grant select on missions, deliveries, delivery_files, mission_events, alerts to anon, authenticated;
