<!--
Sync Impact Report
- Version change: 2.0.0 → 2.1.0 (MINOR: hallazgos del segundo /speckit-analyze)
  II: la regla se aplica a los fondos de la bóveda; los que nunca entraron se devuelven con
      `excess_refund` registrado (C1, U2)
  VI: el plazo del ortomosaico corre desde la aprobación de las crudas (I1)
  Stack: el programa se construye con Anchor 1.0.1 en WSL; Playground queda de respaldo
- Historial: 1.1.0 → 2.0.0 (MAJOR: se redefinen II, IV, VI y VII por el programa onchain);
  1.0.1 → 1.1.0 (aclaraciones de I y III); 1.0.0 → 1.0.1 (nombre PisquOC); template → 1.0.0
- Modified principles:
  II. Trazabilidad del dinero: la prueba pasa de los memos a las cuentas, los eventos y las
      firmas del programa `pisquoc_escrow`
  III. Cero cripto para el usuario: la marca de simulado pasa del memo a `Donation.source` y al
      evento onchain
  IV. Simplicidad y mínimo código: se quita "sin Rust/Anchor". El único código onchain es el
      programa mínimo
  V. Seguridad: "clave de la tesorería" pasa a "clave del operador"
  VI. Plazos como reglas del sistema: los impone el programa con el Clock; pg_cron solo ejecuta
      los cranks
  VII. Pruebas mínimas pero reales: los tests de estados y pagos pasan al programa
- Added sections: ninguna (Stack y Restricciones se amplía con el programa)
- Removed sections: ninguna
- Templates: no se modifican
- Deferred TODOs: ninguno
-->

# Constitución: PisquOC

PisquOC = *pisqu* (pájaro, en quechua) + *OC* (onchain). Es una plataforma de misiones de dron para
la Gestión del Riesgo de Desastres (GRD), financiadas por donantes.

Fuente del diseño: `docs/superpowers/specs/2026-11-27-drones-grd-design.md` (aprobado el 2026-11-27,
con el cambio de la sección 9c aprobado ese mismo día).

## Core Principles

### I. Demo de punta a punta primero

- El primer incremento entregable MUST ser el flujo completo mínimo: crear misión → donar →
  piloto toma → entrega → aprobación → pago → prueba onchain visible. Desde entonces, ningún
  incremento MUST romperlo.
- Se prioriza lo que se ve en la demo sobre lo que solo existe en el roadmap.

Razón: es una hackathon de 3 días con un solo builder. Un flujo completo vale más que muchas
piezas a medias.

### II. Trazabilidad del dinero

- Los fondos de cada misión MUST estar en la bóveda (PDA) del programa `pisquoc_escrow` en Solana
  devnet. El programa MUST permitir que salgan solo hacia el piloto asignado o de vuelta a los
  donantes registrados.
- Cada movimiento de fondos de una bóveda y cada cambio de estado de una misión (donación, toma,
  entrega, aprobación, pago, vencimiento y reembolso) MUST ser una instrucción del programa, con su
  firma y su evento, y MUST reflejarse en Supabase para la UI.
- Los fondos que nunca entraron a una bóveda (el excedente de una donación o un depósito que el
  programa rechazó) MUST devolverse al donante desde el operador, con un evento `excess_refund`
  visible en la línea de tiempo y su firma.
- El donante MUST poder ver, en la página de la misión, cada evento con su enlace al explorer.
- Los saldos de cada misión MUST cuadrar con la cadena: `funded = paid + refunded + saldo de la
  bóveda` (salvo el polvo de redondeo de los reembolsos proporcionales).

Razón: la trazabilidad es la promesa central del producto y la razón para donar.

### III. Cero cripto para el usuario

- Login, donación, KYC y cobro MUST pasar por Pollar cuando Pollar lo soporte en Solana.
  Lo que Pollar no soporta (rampas PEN, retiro en soles, KYC sin proveedor para PE) MUST
  simularse con una etiqueta visible en la UI y, en las donaciones, con `Donation.source =
  simulated` en la cadena. Nunca se presenta como real.
- Ningún usuario MUST necesitar SOL, frases semilla ni conocimientos de wallets. El servidor
  firma las instrucciones del programa como operador, después de verificar la sesión Pollar.
- Los fees MUST ser patrocinados, por Pollar o por el operador. Los términos cripto MUST NOT
  aparecer en la UI principal, salvo en los enlaces de verificación.

Razón: donantes, pilotos y comunidades no son usuarios cripto.

### IV. Simplicidad y mínimo código

- No se crean abstracciones no pedidas, ni interfaces con una sola implementación, ni
  configuración para valores fijos.
- El único código onchain es el programa Anchor `pisquoc_escrow`. MUST tener solo las
  instrucciones que usa la demo y ninguna cuenta ni campo especulativo.
- La máquina de estados de la misión vive en el programa. MUST NOT duplicarse en TypeScript;
  Supabase solo refleja lo que se lee de la cadena.
- Se reusa primero lo que dan Pollar, Supabase (RLS, pg_cron, Storage), Next.js y las librerías ya
  instaladas, antes de agregar dependencias.
- La plataforma MUST NOT procesar ortomosaicos. Solo los guarda y los muestra.

Razón: el tiempo es el recurso más escaso, y cada línea extra es un riesgo para la demo.

### V. Seguridad en límites de confianza

- La clave del operador, las API keys (Pollar, Firecrawl, Supabase service role) y los demás
  secretos MUST vivir solo en el servidor (env de Vercel o secrets de Supabase). Nunca en el
  cliente ni en el repo.
- Todas las tablas MUST tener RLS activo con políticas explícitas, o con un deny-all documentado.
- Cada API route MUST validar sus entradas y la identidad y rol del usuario antes de firmar una
  instrucción como operador.
- El programa MUST validar cada cuenta (seeds, `has_one`, mint, owner) y rechazar cualquier
  transición inválida, aunque la pida el operador.

Razón: es un sistema que mueve dinero. La seguridad no se recorta por la prisa de la hackathon.

### VI. Plazos como reglas del sistema

- Plazos: 12 h desde que el piloto toma la misión hasta la entrega; 48 h para el ortomosaico
  desde la aprobación de las crudas; 72 h de revisión con auto-aprobación; 7 días para alcanzar la
  meta de fondos.
- Los plazos MUST imponerse en el programa con el `Clock` de Solana. Las instrucciones de
  vencimiento MUST ser permissionless. pg_cron las ejecuta cada minuto, pero cualquiera puede
  ejecutarlas.
- Las misiones que no son de demo MUST usar exactamente esos plazos, y el programa lo valida. Las
  de demo pueden usar plazos cortos y MUST mostrarse marcadas como demo.
- Repetir una instrucción MUST NOT pagar ni reembolsar dos veces. Lo garantizan los estados y las
  PDAs del programa.

Razón: el piloto y el donante dependen de que las reglas se cumplan aunque nadie esté mirando,
incluida la plataforma.

### VII. Pruebas mínimas pero reales

- El programa MUST tener tests (LiteSVM, adelantando el `Clock` para probar los plazos reales) que
  cubran: el flujo de reporte rápido, el 50/50 del mapeo, el doble rechazo, los vencimientos, el
  reembolso proporcional y los intentos de pagar a una cuenta que no es del piloto.
- Off-chain, solo se testea la lógica pura que quede: KML, intents y la decisión de reintento del
  outbox.
- No se hacen suites extensas ni tests de UI, salvo que se pidan.

Razón: el riesgo está en el dinero y en los estados, no en los botones.

### VIII. Demo con respaldo

- MUST existir un set de datos de ejemplo cargable (misiones, donantes, el ortomosaico real del
  fundador), con misiones ya pagadas en la cadena, y alertas oficiales ya leídas y guardadas.
- La demo MUST NOT depender de que una fuente externa (Firecrawl, rampas Pollar, RPC) responda en
  vivo. Si una falla, se usa el respaldo: datos sembrados, un RPC alternativo y el video.
- MUST existir un video grabado del flujo completo antes de presentar.

Razón: las demos en vivo fallan en el peor momento.

## Stack y Restricciones

- Frontend y API: Next.js (TypeScript), desplegado en Vercel (plan Hobby).
- Datos, Storage y cron: Supabase Cloud (plan gratis). Los archivos subidos MUST respetar el
  límite de tamaño del plan; el ortomosaico se sube en una versión web.
- Programa onchain: Anchor `pisquoc_escrow` (Anchor 1.0.1). Se construye, se testea con LiteSVM y
  se despliega en devnet desde WSL (Ubuntu), en el workspace `anchor/` del repo. Solana Playground
  es el respaldo. El cliente TypeScript se genera desde el IDL con Codama.
- Pagos, identidad y rampas: Pollar (Solana), con rampas QR y banco de Perú cuando estén
  disponibles. Si no, el paso fiat se simula y el depósito en la bóveda se hace de verdad en
  devnet.
- Alertas: Firecrawl sobre fuentes oficiales de Perú (SENAMHI, INDECI/COEN, CENEPRED).
- Red: Solana devnet y USDC de devnet. Mainnet está fuera del alcance de la hackathon.
- Idioma de la UI: español.

## Flujo de Desarrollo

- Se sigue spec-kit: specify → (clarify) → plan → tasks → implement, guiado por el diseño aprobado.
- Para lo específico de Solana (programa, transacciones, USDC, RPC, cliente) se usa la skill
  `solana-dev`.
- Gate antes de dar una tarea por terminada: el flujo de punta a punta sigue funcionando (I) y
  pasan los tests del programa y los off-chain (VII).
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

**Version**: 2.1.0 | **Ratified**: 2026-11-27 | **Last Amended**: 2026-11-27
