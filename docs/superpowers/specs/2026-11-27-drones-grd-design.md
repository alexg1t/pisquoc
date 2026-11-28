# Diseño: plataforma de misiones de dron para GRD financiadas por donantes

- Fecha: 2026-11-27
- Contexto: Dev3pack Global Hackathon (Solana), 27–29 nov 2026. Un solo builder, web app.
- Nombre del producto: **[usuario] PisquOC**. *Pisqu* significa pájaro en quechua y *OC* viene de onchain.
- Estado: **aprobado por el usuario el 2026-11-27**. Siguiente paso: spec-kit.

Las decisiones marcadas **[mi decisión]** las propuso Claude y el usuario no las ha objetado. Las marcadas **[usuario]** las tomó el usuario. Todo lo que no lleva marca sale directo de la conversación.

## 1. Intención y porqué

En LatAm muchas comunidades viven expuestas a desastres naturales (huaicos, inundaciones, deslizamientos). Hay pilotos de dron dispuestos a ayudar, pero nadie financia sus vuelos y nadie le muestra al donante qué produjo su dinero. Las redes que existen (WeRobotics/Flying Labs, PLANANDES en Perú, Drones SAR Chile) **coordinan** pilotos, pero no **financian** cada misión ni pagan al piloto en su moneda local.

Esta plataforma conecta tres cosas:

1. Alguien que necesita ver un área (antes del desastre, después o durante la recuperación) crea una misión.
2. Los donantes financian esa misión concreta.
3. Un piloto la vuela, entrega imágenes e informes, y cobra en su banco o con QR local.

Cada dólar se puede rastrear públicamente hasta el vuelo que pagó, y esa trazabilidad es el gancho para donar. El fundador es piloto de dron y vive cerca de zonas de desastre, y lo usamos en el pitch y en la demo con un vuelo real.

## 2. Roles

- **Creador de misión:** define el área, el tipo de misión y la meta de fondos, y aprueba la entrega. Puede ser un donante, un proyecto altruista o alguien de la comunidad.
- **Donante:** aporta dinero a una misión y sigue su resultado.
- **Piloto:** toma la misión, vuela, entrega y cobra.
- **Comunidad afectada:** recibe el resultado (imágenes e informe).
- **Fase 2 (roadmap, no se construye):** ONGs y municipalidades publican y pagan misiones con los mismos rieles. Es el modelo de negocio del pitch (comisión o suscripción).

## 3. Objetivos, no objetivos y anti-objetivos

**Objetivos (demo de la hackathon)**
- Flujo completo de punta a punta: crear misión, donar, piloto toma, entrega, aprobación, pago, prueba onchain visible.
- Los dos tipos de misión funcionan, incluido el pago en dos partes del mapeo.
- Ortomosaico real del fundador superpuesto en el mapa.
- Nadie necesita saber de cripto: login, donación y cobro pasan por Pollar.

**No objetivos (fuera de la hackathon)**
- Procesar ortomosaicos en la plataforma. El piloto los procesa con su propio software (ODM, Pix4D, etc.).
- Varios pilotos por misión o reparto en cuadrículas (roadmap).
- Sistema de disputas completo (solo un reintento).
- Mainnet y pagos reales.
- Escrow Anchor propio (enfoque B, mejora posterior; ver §9).
- App móvil.
- Comisiones de la plataforma.

**Anti-objetivos (fracaso aunque funcione)**
- El donante no puede ver a dónde fue su dinero.
- El piloto necesita entender cripto o tener SOL para cobrar.
- El piloto no cobra porque el creador no respondió.
- La demo en vivo depende de algo frágil y no hay respaldo grabado.

## 4. Restricciones

- 3 días, un builder con conocimiento técnico parcial.
- Web app. **[mi decisión]** Next.js (TypeScript).
- **[usuario]** País de lanzamiento: **Perú**.
- Sponsors que se van a usar: **Pollar** (wallets, rampas QR/banco, KYC, fees patrocinados en Solana), **Supabase** (datos, storage, cron) y **[usuario] Firecrawl** (alertas oficiales, ver §5.4). ElevenLabs (informe en audio para la comunidad) queda en el roadmap.
- **[mi decisión]** Devnet de Solana, modo de pruebas de Pollar si existe, y USDC de devnet.
- Ejecución con `github/spec-kit` (spec → plan → tasks) y `solana-foundation/solana-dev-skill`.

## 5. Misiones

### 5.1 Tipos

| | Tipo 1: Reporte rápido | Tipo 2: Mapeo |
|---|---|---|
| Para qué | Ver ya cómo está un lugar | Medir y comparar con precisión |
| El creador define | Punto o área (polígono) y qué quiere ver | Polígono y plan de vuelo (altura, traslape frontal y lateral) |
| La app genera | — | Archivo KML del polígono para que el piloto lo importe en su app de vuelo |
| El piloto entrega | Fotos y videos con ubicación, más una nota corta | Parte 1: imágenes crudas. Parte 2: ortomosaico e informe |
| Pago | 100 % al aprobar | **[usuario]** En dos partes. **[mi decisión]** 50 % por las crudas y 50 % por el ortomosaico |

El piloto ve el área en hectáreas antes de aceptar.

### 5.2 Estados y plazos

```
financiando ──(meta alcanzada)──▶ disponible ──(piloto toma)──▶ en_vuelo
   │                                  ▲                            │
   │ 7 días sin meta                  │ pasan 12 h sin entrega     │ entrega (≤12 h)
   ▼                                  │                            ▼
reembolso / pasar a otra misión       └──────────────────── en_revision ──(aprueba o pasan 72 h)──▶ pagada (tipo 1)
                                                                   │                           │
                                                                   │ rechaza con motivo        ▼ (tipo 2: paga parte 1)
                                                                   ▼                     procesando_orto ──(≤48 h)──▶ en_revision_orto ──(aprueba o 72 h)──▶ pagada
                                                          piloto reenvía una vez               │ pasan 48 h sin ortomosaico
                                                          (2º rechazo ⇒ disponible)             ▼
                                                                                         parte 2 vuelve al fondo de la misión
```

Reglas:
- **[usuario]** El piloto tiene **12 h como máximo** desde que inicia la misión para entregar.
- **[mi decisión]** Tomar la misión es iniciarla. El reloj de 12 h arranca al aceptar.
- **[mi decisión]** Si pasan 12 h sin entrega, la misión vuelve a `disponible` y el perfil del piloto registra "no entregada".
- **[usuario]** Aprueba quien creó la misión.
- **[mi decisión]** Si el creador no responde en 72 h, la entrega se aprueba sola.
- **[mi decisión]** El creador solo puede rechazar dando un motivo. El piloto reenvía una vez. Si hay un segundo rechazo, la misión vuelve a `disponible` y el piloto no cobra esa parte.
- **[usuario]** El ortomosaico se entrega después de las crudas. **[mi decisión]** Plazo de 48 h desde que se **aprueban** las crudas. (Cambio tras /speckit-analyze: el piloto solo puede subir el ortomosaico después de la aprobación, así que si el plazo empezara en la entrega podría vencer antes de que pudiera entregarlo.) Si no llega, el piloto se queda con la parte 1 y la parte 2 vuelve al fondo de la misión.
- **[mi decisión]** Un piloto solo puede tomar la misión cuando la meta está completa. El creador puede donar a su propia misión para que salga antes.
- **[mi decisión]** Si la meta no se alcanza en 7 días, el donante elige entre reembolso o pasar el dinero a otra misión de la misma zona.

### 5.3 Entregables y archivos

- Los archivos van a Supabase Storage y se calcula el hash SHA-256 de cada uno.
- **[mi decisión]** Para la demo, el ortomosaico se sube en una versión web (GeoTIFF/COG comprimido, o PNG más sus límites geográficos) dentro del límite de tamaño de Supabase. En el plan gratis ese límite es 50 MB por archivo; el builder lo verifica. El archivo a resolución completa puede ir como enlace externo, con su hash registrado.

### 5.4 Alertas oficiales con Firecrawl

- Un job programado usa Firecrawl para leer alertas oficiales de Perú: avisos meteorológicos de SENAMHI, reportes de emergencia de INDECI/COEN y escenarios de riesgo de CENEPRED (SIGRID).
- **[mi decisión]** El builder elige las 2 o 3 fuentes concretas según cuáles se puedan leer bien.
- El job extrae la zona afectada (departamento, provincia o distrito), el tipo de peligro, la fecha y el enlace a la fuente, y lo guarda en Supabase.
- Las alertas aparecen como una capa en el mapa de misiones. Desde una alerta, el usuario puede pulsar "Crear misión aquí" y la misión sale prellenada: zona, tipo sugerido (antes de una lluvia = mapeo preventivo; después de un evento = reporte rápido) y enlace a la alerta.
- **[mi decisión]** La plataforma solo sugiere misiones, nunca las crea sola. Una persona siempre las crea.
- Respaldo para la demo: alertas reales ya leídas y guardadas, por si una fuente cae en vivo.

## 6. Dinero (enfoque A; **reemplazado por §9c**, que pone los fondos en el escrow onchain)

- Las donaciones entran por Pollar (tarjeta, QR local o wallet) a una **wallet tesorería de la plataforma**.
- Supabase lleva el saldo asignado a cada misión: donaciones, partes pagadas, reembolsos.
- El pago al piloto es una transferencia de USDC desde la tesorería a su wallet Pollar. El piloto retira a su banco o QR local con la rampa de Pollar.
- Pollar patrocina los fees, así que nadie necesita SOL.
- **[mi decisión]** El piloto necesita KYC de Pollar para cobrar. Donantes y creadores solo necesitan login.
- **[mi decisión]** Sello opcional de "licencia verificada" en el perfil del piloto: sube una foto de su licencia y la plataforma la revisa a mano. Una misión puede exigir el sello. Prioridad baja.
- Limitación asumida: el dinero queda en custodia de la plataforma. Se explica en el pitch, y B (escrow) es la mejora.

## 7. Prueba onchain (**reemplazado por §9c**: ya no hay memos; la prueba es el programa)

Cada evento importante se escribe en Solana devnet con el programa SPL Memo, firmado por la wallet de la plataforma:

- `donacion` (misión, monto, referencia del pago)
- `entrega` (misión, parte, SHA-256 de los archivos)
- `aprobacion` o `auto_aprobacion`
- `pago` (misión, parte, monto, firma de la transferencia)
- `reembolso`

La página de cada misión muestra la línea de tiempo con enlaces al explorer. Ese es el "uso de Solana" que ven los jueces.

## 8. Pantallas

1. **Mapa de misiones:** misiones por estado y tipo, con filtros, más la capa de alertas oficiales (§5.4) con su botón "Crear misión aquí".
2. **Crear misión:** dibujar el polígono, elegir el tipo, parámetros de vuelo (tipo 2), descripción, meta de fondos. Exportar KML.
3. **Detalle de misión:** mapa con polígono y entregas superpuestas, barra de fondos, donantes, piloto, línea de tiempo onchain, botón "Donar".
4. **Antes/después:** deslizador entre dos capas de la misma zona. En el producto compara dos ortomosaicos de misiones repetidas. **[mi decisión]** Para la demo, el fundador tiene un solo ortomosaico ([usuario]), así que el deslizador compara la imagen satelital base (con su fecha) contra el ortomosaico del dron (con su fecha), con las dos fechas visibles. Así se muestra honestamente la diferencia de detalle y de actualidad.
5. **Panel del piloto:** misiones disponibles con hectáreas y monto, mis misiones con su cuenta regresiva de 12 h o 48 h, subir entrega.
6. **Revisión del creador:** ver la entrega, aprobar o rechazar con motivo, cuenta regresiva de 72 h.
7. **Perfil del piloto:** vuelos hechos, hectáreas mapeadas, entregas a tiempo, sello de licencia.

Social: el donante "sigue" sus misiones y ve su resultado en un feed simple.

## 9. Enfoques considerados

- **A. Tesorería con Pollar y prueba con Memo (elegido para empezar).** No requiere Rust, funciona de punta a punta rápido, y Pollar hace lo pesado. En contra: el dinero queda en custodia.
- **B. Escrow con un programa Anchor propio** (PDA por misión que guarda el USDC; instrucciones de depósito, aprobación, reembolso y liberación por plazo). Es trustless y más nativo de Solana. Es el mayor riesgo en 3 días, y no está verificado que las wallets de Pollar firmen instrucciones de un programa propio.
- **C. A primero y luego B.** **[usuario]** "Primero vamos con la A para tener la demo asegurada." B se hace si sobra tiempo al final del día 2. Si no, se presenta como roadmap.
- Se descartó construir A y B en paralelo desde el día 1 (dobla el trabajo para un solo builder). La convivencia A para donantes fiat y B para donantes cripto queda como extra opcional.

## 9b. Deploy ([usuario] Vercel + Supabase)

| Pieza | Dónde |
|---|---|
| Web app Next.js (pantallas + API routes) | Vercel, plan Hobby |
| Base de datos, Storage, RLS | Supabase Cloud, plan gratis |
| Plazos de 12/48/72 h y 7 días | `pg_cron` en Supabase, cada minuto (el cron de Vercel Hobby solo corre una vez al día) |
| Lectura de alertas con Firecrawl | Supabase Edge Function programada con `pg_cron` |
| Clave de la wallet tesorería y API keys | Solo en el servidor: env de Vercel o secrets de Supabase. Si Pollar custodia la tesorería, preferir esa opción. |
| Programa `pisquoc_escrow` e instrucciones | Solana devnet (RPC público o Helius gratis), ver §9c |

## 9c. Cambio 2026-11-27: programa onchain obligatorio ([usuario] opción 1, devnet)

La hackathon exige un smart contract o Program Address. Por eso el escrow pasa de ser una mejora
(enfoque B) a ser el núcleo. **[usuario]** Se elige la opción 1, escrow con operador, desplegado en
devnet. Se descartan la opción 2 (registro sin escrow: el dinero seguiría en custodia) y la opción 3
(wallets externas: rompe el "cero cripto" y deja de usar Pollar).

**Restricción:** las wallets gestionadas de Pollar solo hacen `sendPayment`. No firman
instrucciones de programas propios. El servidor actúa como **operador**: verifica la sesión
Pollar del usuario y firma la instrucción en su nombre.

**Programa Anchor `pisquoc_escrow`** (Anchor 1.0.1). Se construye, se testea con LiteSVM y se
despliega en devnet desde WSL, en el workspace `anchor/` del repo. Solana Playground queda de
respaldo.

Cuentas:
- `Config` PDA `["config"]`: `admin`, `operator` y `usdc_mint`.
- `Mission` PDA `["mission", mission_id(16 bytes)]`: `creator`, `kind` (QuickReport o Mapping),
  `goal`, `funded`, `paid`, `refunded`, `status`, `pilot`, `part`, `reject_count`, los cuatro
  plazos (`*_deadline`, i64), las cuatro duraciones (segundos), `raw_hash`, `final_hash` (32 bytes) y
  los bumps.
- `vault`: token account PDA `["vault", mission]` con autoridad = la PDA de la misión.
- `Donation` PDA `["donation", mission, donation_id(16 bytes)]`: `donor` (wallet a la que se
  reembolsa), `amount`, `settled`. Las seeds hacen que una donación no se pueda registrar dos
  veces.

Instrucciones:

| Instrucción | Firma | Qué garantiza el programa |
|---|---|---|
| `initialize` | admin | Fija `operator` y `usdc_mint` |
| `create_mission` | operador | Crea la misión y su bóveda. Guarda las duraciones de los plazos |
| `deposit` | operador | Mueve USDC de la cuenta del operador a la bóveda y crea `Donation`. Monto ≤ lo que falta. Si `funded == goal`, la misión pasa a `Available` |
| `take` | operador | Solo desde `Available` y con `pilot ≠ creator`. Fija el plazo de vuelo |
| `submit_delivery(part, hash)` | operador | Solo dentro del plazo. Guarda el hash. Fija el plazo de revisión |
| `approve` | operador | Transfiere de la bóveda **solo al piloto asignado**, por el 100 % o el 50 % según la parte. El cambio de estado y el pago son atómicos. Al aprobar las crudas, fija el plazo del ortomosaico |
| `reject` | operador | Primer rechazo: vuelve a vuelo o a procesando. Segundo rechazo: `Available` (o `Partial` si era el ortomosaico) |
| `crank_expire` | **cualquiera** | Con el `Clock`: vencimiento de meta → `FundingFailed`; vencimiento de vuelo → `Available`; vencimiento de ortomosaico → `Partial` |
| `crank_auto_approve` | **cualquiera** | Con el `Clock`: si pasó el plazo de revisión, paga al piloto igual que `approve` |
| `refund(donation)` | **cualquiera** | Solo en `FundingFailed` o `Partial`. Paga al `donor` registrado su parte proporcional de lo retenido. Marca `settled` |
| `reassign(donation, target)` | operador | Mueve la parte proporcional de bóveda a bóveda y crea `Donation` en la misión destino (prioridad baja) |

**Pitch:** "la plataforma no puede quedarse con el dinero". El dinero solo sale hacia el piloto
asignado o de vuelta a cada donante. Los plazos los impone el `Clock` de Solana y cualquiera puede
ejecutarlos.

**Confianza que queda en el operador** (se explica en el pitch): que la aprobación del creador y la
asignación del piloto sean las reales. Mejora futura: quien tenga una wallet externa firma
directamente.

**Cambios que esto produce en el resto del diseño:**
- Las donaciones siguen el camino donante → `sendPayment` a la cuenta del operador → `deposit` a la
  bóveda, enseguida. (Se descartó enviar directo a la bóveda: el programa no tendría cómo
  registrar ese depósito sin contarlo dos veces.)
- Los **memos se eliminan**. La prueba son las cuentas del programa, los eventos (`emit!`) y las
  firmas de cada instrucción.
- La **máquina de estados vive en el programa**. Supabase solo refleja el estado leído de la
  cadena para la UI. La máquina de TypeScript se elimina, y los tests de estados pasan a ser tests
  del programa con LiteSVM.
- **Reloj de demo:** el `Clock` de devnet no se puede adelantar. Las misiones de demo se crean con
  duraciones cortas (por ejemplo, 12 h → 2 min) y la UI las marca como "demo". `advance-clock` se
  elimina.
- El fiat simulado se deposita desde el fondo del operador, y su `Donation.donor` es el operador.
- pg_cron llama cada minuto a un endpoint que ejecuta `crank_*` sobre las misiones vencidas. Como
  son permissionless, también las puede ejecutar cualquier otra persona.

## 10. Guion de la demo (propuesta)

1. Mapa con una alerta real de SENAMHI o INDECI (Firecrawl) sobre la zona del fundador.
2. Desde la alerta, un donante crea una misión de mapeo prellenada, ajusta el polígono y dona con QR o tarjeta (Pollar).
3. El piloto (el fundador) toma la misión y aparece la cuenta regresiva de 12 h.
4. Sube las crudas: se paga la parte 1 y se ve en el explorer.
5. Sube su ortomosaico real: aparece superpuesto en el mapa y luego en el deslizador satélite vs. dron.
6. El creador aprueba, se paga la parte 2, y la línea de tiempo onchain queda completa.
7. Cierre con la fase 2 (municipalidades y ONGs) y el escrow B.

Respaldo: un video grabado del mismo flujo por si falla algo en vivo.

## 11. Decisiones del usuario resueltas tras la revisión

- País: Perú.
- Sponsor extra: Firecrawl.
- Imágenes de la demo: un ortomosaico real del fundador.

## 12. Queda para el builder

- Verificar en la documentación de Pollar qué soporta: Solana devnet o sandbox, wallet tesorería del lado servidor, transferencias USDC, transacciones Memo con fee patrocinado, KYC, y rampas QR/banco **para Perú** (no está confirmado qué métodos peruanos soporta). Si las rampas no funcionan en sandbox o en Perú, simular el paso fiat y hacer real la transferencia USDC en devnet.
- Elegir y probar las fuentes de alertas para Firecrawl (SENAMHI, INDECI/COEN, CENEPRED), y cómo convertir la zona de la alerta en geometría (límites de distritos de Perú en GeoJSON).
- Cómo se vincula la identidad de Pollar con los usuarios de Supabase, y las políticas RLS.
- Esquema de tablas, cron (pg_cron o Edge Function programada) para los plazos de 12, 48 y 72 h y de 7 días.
- Librería de mapas (Leaflet o MapLibre), dibujo de polígonos, exportación KML y visualización de GeoTIFF o imágenes con límites.
- Cálculo del hash y formato JSON del memo.
- Datos de ejemplo para la demo.
