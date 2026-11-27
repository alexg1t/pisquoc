<!--
Sync Impact Report
- Version change: 1.0.0 → 1.0.1 (PATCH: se define el nombre del producto, PisquOC)
- Historial: (template sin ratificar) → 1.0.0, primera ratificación
- Modified principles: ninguno
- Added principles:
  I. Demo de punta a punta primero
  II. Trazabilidad del dinero
  III. Cero cripto para el usuario
  IV. Simplicidad y mínimo código
  V. Seguridad en límites de confianza
  VI. Plazos como reglas del sistema
  VII. Pruebas mínimas pero reales
  VIII. Demo con respaldo
- Added sections: Stack y Restricciones; Flujo de Desarrollo; Governance
- Removed sections: ninguna
- Templates: no se modifican (los leen en tiempo de ejecución)
- Deferred TODOs: ninguno
-->

# Constitución: PisquOC

PisquOC = *pisqu* (pájaro, en quechua) + *OC* (onchain). Es una plataforma de misiones de dron para
la Gestión del Riesgo de Desastres (GRD), financiadas por donantes.

Fuente del diseño: `docs/superpowers/specs/2026-11-27-drones-grd-design.md` (aprobado el 2026-11-27).

## Core Principles

### I. Demo de punta a punta primero

- Cada incremento MUST dejar funcionando el flujo completo: crear misión → donar → piloto
  toma → entrega → aprobación → pago → prueba onchain visible.
- Una función nueva MUST NOT romper ese flujo. Si lo rompe, se revierte antes de seguir.
- Se prioriza lo que se ve en la demo sobre lo que solo existe en el roadmap.

Razón: es una hackathon de 3 días con un solo builder. Un flujo completo vale más que muchas
piezas a medias.

### II. Trazabilidad del dinero

- Cada movimiento de fondos (donación, pago, reembolso) y cada entrega MUST quedar registrado
  en Supabase y con un memo en Solana devnet.
- Ningún pago MUST ejecutarse sin su evento registrado.
- El donante MUST poder ver, en la página de la misión, cada evento con su enlace al explorer.
- Los saldos por misión MUST cuadrar: donado = pagado + reembolsado + retenido.

Razón: la trazabilidad es la promesa central del producto y la razón para donar.

### III. Cero cripto para el usuario

- Login, donación, KYC y cobro MUST pasar por Pollar.
- Ningún usuario MUST necesitar SOL, frases semilla ni conocimientos de wallets.
- Los fees MUST ser patrocinados. Los términos cripto MUST NOT aparecer en la UI principal,
  salvo en los enlaces de verificación.

Razón: donantes, pilotos y comunidades no son usuarios cripto.

### IV. Simplicidad y mínimo código

- No se crean abstracciones no pedidas, ni interfaces con una sola implementación, ni
  configuración para valores fijos.
- La fase A MUST NOT incluir Rust ni Anchor. El escrow onchain (fase B) es una mejora posterior.
- Se reusa primero lo que dan Pollar, Supabase (RLS, pg_cron, Storage, Edge Functions), Next.js y
  las librerías ya instaladas, antes de agregar dependencias.
- La plataforma MUST NOT procesar ortomosaicos. Solo los guarda y los muestra.

Razón: el tiempo es el recurso más escaso, y cada línea extra es un riesgo para la demo.

### V. Seguridad en límites de confianza

- La clave de la tesorería, las API keys (Pollar, Firecrawl, Supabase service role) y los demás
  secretos MUST vivir solo en el servidor (env de Vercel o secrets de Supabase). Nunca en el
  cliente ni en el repo.
- Todas las tablas MUST tener RLS activo con políticas explícitas.
- Cada API route y Edge Function MUST validar sus entradas y la identidad y rol del usuario
  antes de mover fondos o cambiar el estado de una misión.
- Las transiciones de estado y los pagos MUST decidirse en el servidor, nunca en el cliente.

Razón: es un sistema que mueve dinero. La seguridad no se recorta por la prisa de la hackathon.

### VI. Plazos como reglas del sistema

- Plazos: 12 h desde que el piloto toma la misión hasta la entrega; 48 h para el ortomosaico
  desde la entrega de las crudas; 72 h de revisión con auto-aprobación; 7 días para alcanzar la
  meta de fondos.
- Los plazos MUST aplicarse con `pg_cron` en Supabase, nunca solo en el cliente.
- Las transiciones de la máquina de estados de la misión MUST ser idempotentes, para que un cron
  repetido no pague dos veces.

Razón: el piloto y el donante dependen de que las reglas se cumplan aunque nadie esté mirando.

### VII. Pruebas mínimas pero reales

- Cada lógica de dinero o de estados MUST tener un test pequeño que falle si la lógica se rompe:
  máquina de estados de la misión, cálculo del pago 50/50, vencimiento de plazos e idempotencia
  de los pagos.
- No se hacen suites extensas ni tests de UI, salvo que se pidan.

Razón: el riesgo está en el dinero y en los estados, no en los botones.

### VIII. Demo con respaldo

- MUST existir un set de datos de ejemplo cargable (misiones, donantes, el ortomosaico real del
  fundador) y alertas oficiales ya leídas y guardadas.
- La demo MUST NOT depender de que una fuente externa (Firecrawl, rampas Pollar, RPC) responda
  en vivo. Si una falla, se usa el respaldo.
- MUST existir un video grabado del flujo completo antes de presentar.

Razón: las demos en vivo fallan en el peor momento.

## Stack y Restricciones

- Frontend y API: Next.js (TypeScript), desplegado en Vercel (plan Hobby).
- Datos, Storage, cron y Edge Functions: Supabase Cloud (plan gratis). Los archivos subidos MUST
  respetar el límite de tamaño del plan; el ortomosaico se sube en una versión web.
- Pagos, identidad y rampas: Pollar (Solana), con rampas QR y banco de Perú cuando estén
  disponibles. Si no, el paso fiat se simula y la transferencia USDC en devnet se hace de verdad.
- Alertas: Firecrawl sobre fuentes oficiales de Perú (SENAMHI, INDECI/COEN, CENEPRED).
- Red: Solana devnet y USDC de devnet. Mainnet está fuera del alcance de la hackathon.
- Idioma de la UI: español.

## Flujo de Desarrollo

- Se sigue spec-kit: specify → (clarify) → plan → tasks → implement, guiado por el diseño aprobado.
- Para lo específico de Solana (transacciones, memos, USDC, RPC) se usa la skill `solana-dev`.
- Gate antes de dar una tarea por terminada: el flujo de punta a punta sigue funcionando (I) y
  pasan los tests de dinero y estados (VII).
- Los commits los decide el builder. No hay auto-commit sin pedirlo.

## Governance

- Esta constitución prevalece sobre otras prácticas del proyecto. Si un plan o tarea la
  contradice, se corrige el plan o se enmienda la constitución de forma explícita.
- Enmiendas: el builder puede enmendarla en cualquier momento, dejando el cambio y su razón en el
  Sync Impact Report.
- Versionado semántico: MAJOR si se quitan o redefinen principios; MINOR si se agrega un principio
  o sección; PATCH si se aclara o corrige redacción.
- Cumplimiento: `/speckit-plan` y `/speckit-analyze` MUST verificar los principios. Cualquier
  complejidad adicional MUST justificarse en el plan.

**Version**: 1.0.1 | **Ratified**: 2026-11-27 | **Last Amended**: 2026-11-27
