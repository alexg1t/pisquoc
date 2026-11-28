-- Drones (docs/superpowers/specs/2026-11-28-drones-por-mision-design.md). Los ids vienen de lib/drones.ts y se validan
-- en la API, así agregar un modelo no exige una migración.
alter table profiles add column drones text[] not null default '{}';
-- null = misión libre (cualquier dron).
alter table missions add column allowed_drones text[], add column pilot_drone text;
