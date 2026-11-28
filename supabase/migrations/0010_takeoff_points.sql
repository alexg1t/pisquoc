-- Puntos de despegue sugeridos por el creador (docs/superpowers/specs/2026-11-28-puntos-despegue-design.md).
-- Lista de { lat, lng, note? }; como máximo 3 (lo valida la API).
alter table missions add column takeoff_points jsonb not null default '[]';
