-- Inicio del último intento de envío de un evento del outbox. Un evento en 'sending' con más de
-- 5 minutos (lib/ledger/next-action.ts, STALE_MS) es de un proceso que murió: se reintenta.
alter table mission_events add column sending_at timestamptz;
