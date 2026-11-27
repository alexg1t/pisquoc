# Feature Specification: PisquOC MVP: misiones de dron para GRD financiadas por donantes

**Feature Branch**: `001-pisquoc-mvp`

**Created**: 2026-11-27

**Status**: Draft

**Input**: User description: "PisquOC: plataforma web donde donantes financian misiones de dron para la Gestión del Riesgo de Desastres (GRD) en Perú, pilotos voluntarios/freelance las vuelan y entregan imágenes, y cada dólar es trazable hasta el vuelo que pagó. Fuente completa y aprobada: docs/superpowers/specs/2026-11-27-drones-grd-design.md. Nombre corto de la feature: pisquoc-mvp."

> **Cambio 2026-11-27** (`docs/superpowers/specs/2026-11-27-roles-y-financiamiento-design.md`): hay dos tipos
> de cuenta, **creador** y **miembro** (vuela y dona). El creador paga el vuelo completo al crear la misión y
> las donaciones son un **bono para el piloto**. Si nadie toma la misión en 7 días, falla y todo se devuelve
> solo. Los requisitos marcados "(cambio 2026-11-27)" mandan sobre las historias de abajo donde difieran.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Crear una misión y financiarla con trazabilidad (Priority: P1)

Una persona preocupada por una zona en riesgo crea una misión de reporte rápido: marca el área en
un mapa, describe qué quiere ver y fija una meta de fondos. Los donantes encuentran la misión, donan
con un medio de pago local (tarjeta o QR) sin saber nada de cripto, y ven su donación en la línea de
tiempo pública de la misión, con un enlace para verificarla en un registro público.

**Why this priority**: es la promesa central del producto: dinero trazable hacia una misión
concreta. Sin financiamiento no hay vuelos.

**Independent Test**: crear una misión, donar desde dos cuentas distintas hasta completar la meta y
comprobar que la barra de fondos, la lista de donantes y la línea de tiempo pública muestran cada
donación con su enlace verificable.

**Acceptance Scenarios**:

1. **Given** un usuario con sesión iniciada, **When** dibuja un área, elige "reporte rápido", escribe
   la descripción y fija una meta de USD 100, **Then** la misión aparece en el mapa en estado
   "financiando" con 0 de 100.
2. **Given** una misión en "financiando", **When** un donante dona USD 30 con QR o tarjeta,
   **Then** la barra muestra 30 de 100, el donante aparece en la lista y la línea de tiempo muestra
   el evento "donación" con su enlace de verificación.
3. **Given** una misión con 90 de 100, **When** un donante dona USD 10, **Then** la misión pasa a
   "disponible" y los pilotos pueden verla como tomable.
4. **Given** un donante sin wallet ni cripto, **When** completa una donación, **Then** en ningún
   paso se le pide comprar cripto, guardar frases semilla ni pagar comisiones de red.

---

### User Story 2 - El piloto vuela, entrega y cobra (Priority: P2)

Un piloto verificado ve las misiones disponibles con su área en hectáreas y su monto, toma una, vuela
y sube fotos y videos con una nota corta. El creador de la misión revisa la entrega y la aprueba. El
piloto recibe el pago y puede retirarlo a su banco o billetera local en soles.

**Why this priority**: cierra el ciclo de valor: un vuelo real se paga y se puede verificar.

**Independent Test**: con una misión ya financiada (datos de ejemplo), un piloto la toma, sube una
entrega, el creador la aprueba y el piloto ve el pago acreditado y el evento "pago" en la línea de
tiempo.

**Acceptance Scenarios**:

1. **Given** un piloto con identidad verificada y una misión "disponible", **When** la toma,
   **Then** la misión pasa a "en vuelo", queda asignada a él y se muestra la cuenta regresiva de 12 h.
2. **Given** una misión "en vuelo" del piloto, **When** sube al menos un archivo y una nota,
   **Then** la misión pasa a "en revisión", cada archivo queda con su huella de integridad y la
   línea de tiempo muestra el evento "entrega".
3. **Given** una misión "en revisión", **When** el creador aprueba, **Then** el piloto recibe el
   100 % de los fondos de la misión, la misión pasa a "pagada" y la línea de tiempo muestra
   "aprobación" y "pago" con sus enlaces.
4. **Given** una misión "en revisión", **When** el creador rechaza con un motivo, **Then** el piloto
   ve el motivo y puede reenviar una vez. Si hay un segundo rechazo, la misión vuelve a
   "disponible" y el piloto no cobra.
5. **Given** un usuario sin identidad verificada, **When** intenta tomar una misión, **Then** se le
   pide completar la verificación antes de continuar.

---

### User Story 3 - Misión de mapeo con pago en dos partes y ortomosaico en el mapa (Priority: P3)

El creador define una misión de mapeo: dibuja el polígono, indica la altura y el traslape, y
descarga el plan como archivo KML para el piloto. El piloto entrega primero las imágenes crudas y
cobra la primera mitad. Después sube el ortomosaico procesado y, cuando se aprueba, cobra la segunda
mitad. El ortomosaico se ve superpuesto en el mapa y se puede comparar con la imagen satelital base.

**Why this priority**: es el momento "wow" de la demo y el entregable más valioso para la GRD.

**Independent Test**: con una misión de mapeo financiada, el piloto entrega crudas (se paga el
50 %), luego el ortomosaico real del fundador (se paga el otro 50 %), y el detalle de la misión
muestra el ortomosaico sobre el mapa con el deslizador satélite vs. dron y ambas fechas visibles.

**Acceptance Scenarios**:

1. **Given** el formulario de creación, **When** el creador elige "mapeo", dibuja el polígono y
   fija la altura y el traslape, **Then** puede descargar un KML con ese polígono.
2. **Given** una misión de mapeo "en vuelo", **When** el piloto sube las imágenes crudas dentro de
   las 12 h, **Then** la misión pasa a revisión de la parte 1. Al aprobarse, el piloto recibe el
   50 % y la misión pasa a "procesando ortomosaico" con una cuenta regresiva de 48 h.
3. **Given** una misión "procesando ortomosaico", **When** el piloto sube el ortomosaico (versión
   web con su ubicación geográfica), **Then** pasa a revisión de la parte 2. Al aprobarse, el piloto
   recibe el 50 % restante y la misión queda "pagada".
4. **Given** una misión de mapeo con ortomosaico entregado, **When** cualquiera abre su detalle,
   **Then** ve el ortomosaico superpuesto en el mapa y un deslizador que compara la imagen satelital
   base con el ortomosaico, indicando la fecha de cada uno.

---

### User Story 4 - Plazos que se cumplen solos (Priority: P4)

Las reglas de tiempo protegen al piloto y al donante aunque nadie esté mirando: el piloto pierde la
misión si no entrega en 12 h, el pago se libera solo si el creador no revisa en 72 h, la segunda
parte vuelve al fondo si el ortomosaico no llega en 48 h, y los donantes deciden qué hacer con su
dinero si la meta no se alcanza en 7 días.

**Why this priority**: sin estas reglas un piloto podría quedarse sin cobrar o una misión quedar
bloqueada para siempre. Se valida simulando el paso del tiempo.

**Independent Test**: adelantar el reloj del sistema en cada escenario y comprobar la transición,
el registro del evento y que ningún pago se ejecuta dos veces.

**Acceptance Scenarios**:

1. **Given** una misión "en vuelo" sin entrega, **When** pasan 12 h desde que el piloto la tomó,
   **Then** vuelve a "disponible", se libera la asignación y el perfil del piloto suma una
   "no entregada".
2. **Given** una entrega "en revisión" sin respuesta del creador, **When** pasan 72 h, **Then** se
   aprueba automáticamente, se paga la parte correspondiente y la línea de tiempo muestra
   "auto-aprobación".
3. **Given** una misión de mapeo con la parte 1 pagada, **When** pasan 48 h sin ortomosaico,
   **Then** el piloto conserva la parte 1 y la parte 2 vuelve al fondo de la misión.
4. **Given** una misión "financiando", **When** pasan 7 días sin alcanzar la meta, **Then** cada
   donante puede elegir entre reembolso o pasar su aporte a otra misión de la misma zona, y cada
   reembolso queda en la línea de tiempo.
5. **Given** cualquier plazo vencido, **When** la verificación de plazos se ejecuta más de una vez,
   **Then** el resultado es el mismo y no hay pagos ni reembolsos duplicados.

---

### User Story 5 - Alertas oficiales que sugieren misiones (Priority: P5)

La plataforma lee alertas oficiales de Perú (avisos meteorológicos, reportes de emergencia,
escenarios de riesgo) y las muestra como una capa en el mapa. Desde una alerta, el usuario pulsa
"Crear misión aquí" y obtiene una misión prellenada que puede revisar antes de publicarla.

**Why this priority**: hace que la plataforma reaccione a los desastres reales, pero el flujo
principal funciona sin esta historia.

**Independent Test**: cargar alertas (en vivo o guardadas), verlas en el mapa, crear una misión
desde una de ellas y comprobar que viene prellenada con zona, tipo sugerido y enlace a la fuente.

**Acceptance Scenarios**:

1. **Given** alertas oficiales leídas, **When** el usuario abre el mapa, **Then** ve cada alerta en
   su zona con tipo de peligro, fecha y enlace a la fuente.
2. **Given** una alerta de lluvias futuras, **When** el usuario pulsa "Crear misión aquí",
   **Then** se abre el formulario con la zona y el tipo "mapeo preventivo" prellenados, y no se
   publica nada hasta que la persona confirma.
3. **Given** una alerta sobre un evento ya ocurrido, **When** el usuario crea la misión desde ella,
   **Then** el tipo sugerido es "reporte rápido".
4. **Given** que las fuentes oficiales no responden, **When** se abre el mapa, **Then** se muestran
   las últimas alertas guardadas con su fecha de lectura.

---

### User Story 6 - Seguir misiones y reputación del piloto (Priority: P6)

El donante sigue las misiones que financió y ve sus resultados en un feed. Cada piloto tiene un
perfil público con vuelos hechos, hectáreas mapeadas, porcentaje de entregas a tiempo y, si la
subió, su licencia verificada. Una misión puede exigir licencia verificada.

**Why this priority**: suma confianza y retención, pero no bloquea el flujo de dinero.

**Independent Test**: tras completar misiones con datos de ejemplo, el feed del donante muestra sus
misiones con su estado, y el perfil del piloto muestra estadísticas que coinciden con sus misiones.

**Acceptance Scenarios**:

1. **Given** un donante que financió dos misiones, **When** abre su feed, **Then** ve ambas con su
   estado actual y, si ya hay entregas, una vista previa.
2. **Given** un piloto con 3 misiones pagadas y 1 no entregada, **When** alguien abre su perfil,
   **Then** ve 3 vuelos, la suma de hectáreas y 75 % de entregas a tiempo.
3. **Given** una misión que exige licencia verificada, **When** un piloto sin sello intenta
   tomarla, **Then** no puede tomarla y ve cómo obtener el sello.

---

### Edge Cases

- Una donación que supera lo que falta para la meta: antes de pagar, se le indica al donante el
  monto máximo y el campo se ajusta a ese máximo. Nunca se cobra más de lo que falta.
- Dos pilotos intentan tomar la misma misión a la vez: solo uno la obtiene; el otro ve que ya no
  está disponible.
- El creador intenta tomar su propia misión como piloto: no se permite.
- Un archivo de entrega supera el tamaño máximo o tiene un formato no admitido: se rechaza con un
  mensaje claro antes de subirlo.
- El pago al piloto falla en el proveedor: la misión no se marca "pagada", el fallo queda visible y
  se reintenta sin duplicar el pago.
- El registro público no confirma un evento: el evento queda "pendiente de verificación" y se
  reintenta; el saldo no cambia dos veces.
- El ortomosaico no trae ubicación geográfica: se pide al piloto que indique sus límites antes de
  aceptarlo.
- El piloto pierde la conexión al subir la entrega: puede reintentar la subida mientras siga dentro
  del plazo.
- La alerta oficial no indica una zona reconocible: se muestra en la lista pero no en el mapa, y no
  ofrece "Crear misión aquí".
- Un donante pide reembolso de una misión que ya alcanzó la meta: no se permite; los reembolsos
  solo aplican a misiones que no llegaron a la meta en 7 días.

## Requirements *(mandatory)*

### Functional Requirements

**Cuentas y roles**

- **FR-001**: Los usuarios MUST poder iniciar sesión sin crear ni gestionar una wallet cripto.
- **FR-002** (cambio 2026-11-27): Cada usuario MUST elegir una vez su rol: "creador" (crea, paga y revisa
  misiones) o "miembro" (vuela y dona). Solo los creadores (y el admin, para misiones demo) crean misiones;
  solo los miembros toman misiones y donan. El rol solo lo cambia un admin.
- **FR-003**: Solo los usuarios con identidad verificada MUST poder tomar misiones y recibir pagos.
- **FR-004**: Los pilotos MUST poder subir una foto de su licencia para obtener el sello "licencia
  verificada", que asigna un revisor de la plataforma.
- **FR-005**: El creador de una misión MUST NOT poder tomarla como piloto.

**Misiones**

- **FR-006**: El sistema MUST permitir crear misiones de dos tipos: "reporte rápido" (punto o área
  más una descripción) y "mapeo" (polígono, altura y traslape frontal y lateral).
- **FR-007**: El sistema MUST mostrar el área de cada misión en hectáreas.
- **FR-008**: El sistema MUST generar un archivo KML descargable con el polígono de cada misión de
  mapeo.
- **FR-009** (cambio 2026-11-27): El creador MUST fijar el pago al piloto (pago base) en USD y pagarlo
  completo al crear la misión. Se muestra también su equivalente aproximado en soles.
- **FR-010**: El creador MUST poder exigir "licencia verificada" para su misión.
- **FR-011**: El sistema MUST aplicar la máquina de estados de la misión: esperando el pago → disponible
  → en vuelo → en revisión → pagada, más las ramas de mapeo (procesando ortomosaico → revisión de
  ortomosaico), rechazo, vencimiento y reembolso, tal como se describe en el diseño aprobado. Todas
  las transiciones las decide el sistema, nunca el navegador del usuario.

**Donaciones y pagos**

- **FR-012**: Los donantes MUST poder donar con medios de pago locales de Perú (tarjeta o QR) sin
  manejar cripto ni pagar comisiones de red.
- **FR-013** (cambio 2026-11-27): Una misión MUST pasar a "disponible" cuando el pago base del creador
  entra al depósito, por el monto exacto y dentro de 1 h desde su creación.
- **FR-014** (cambio 2026-11-27): Las donaciones MUST sumarse sin tope como bono para el piloto desde que
  la misión está disponible hasta la aprobación final. El piloto asignado MUST NOT donar a su propia misión.
- **FR-015**: Al aprobarse una entrega, el sistema MUST pagar al piloto todo lo retenido (base + bonos)
  en reporte rápido; en mapeo, la mitad de lo recibido hasta entonces por las crudas y el resto (con los
  bonos posteriores) por el ortomosaico.
- **FR-016**: Los pilotos MUST poder retirar lo cobrado a una cuenta bancaria o billetera local en
  soles.
- **FR-017**: Para cada misión, el sistema MUST mantener la igualdad donado = pagado + reembolsado
  + retenido, y mostrar esos cuatro montos.
- **FR-018**: Ningún pago ni reembolso MUST ejecutarse dos veces por la misma causa, aunque la
  operación se reintente.

**Entregas y revisión**

- **FR-019**: El piloto MUST poder subir fotos, videos, notas, imágenes crudas y ortomosaicos según
  el tipo de misión y la fase.
- **FR-020**: El sistema MUST calcular y mostrar una huella de integridad para cada archivo
  entregado.
- **FR-021**: El sistema MUST rechazar archivos que superen el tamaño máximo o no tengan un formato
  admitido, informando el límite.
- **FR-022**: El creador MUST poder aprobar una entrega, o rechazarla indicando un motivo
  obligatorio. El piloto MUST poder reenviar una vez tras un rechazo.
- **FR-023**: El sistema MUST mostrar el ortomosaico superpuesto en el mapa de la misión y un
  deslizador de comparación con la imagen satelital base, con la fecha de cada capa.

**Plazos**

- **FR-024**: El sistema MUST aplicar automáticamente estos plazos: 12 h desde que se toma la
  misión hasta la entrega; 48 h para el ortomosaico desde que se aprueban las crudas; 72 h para que
  el creador revise (después se aprueba sola); 1 h para el pago base del creador; 7 días para que un
  piloto tome la misión desde que queda disponible, que vuelven a correr cada vez que vuelve a disponible
  (cambio 2026-11-27).
- **FR-025**: El sistema MUST aplicar los plazos aunque ningún usuario esté conectado, a más
  tardar 5 minutos después del vencimiento.
- **FR-026**: El sistema MUST mostrar una cuenta regresiva para cada plazo activo al piloto y al
  creador.

**Trazabilidad**

- **FR-027**: Cada donación, entrega (con su huella), aprobación o auto-aprobación, pago y
  reembolso MUST quedar en un registro público verificable por cualquiera.
- **FR-028**: La página de cada misión MUST mostrar su línea de tiempo con cada evento y su enlace
  de verificación.
- **FR-029**: La interfaz principal MUST NOT usar jerga cripto. Los términos técnicos solo aparecen
  en los enlaces de verificación.

**Alertas oficiales**

- **FR-030**: El sistema MUST leer periódicamente alertas oficiales de Perú y guardar la zona, el
  tipo de peligro, la fecha y el enlace a la fuente.
- **FR-031**: El sistema MUST mostrar las alertas como una capa en el mapa y permitir crear una
  misión prellenada desde cada alerta, sin publicarla hasta que una persona la confirme.
- **FR-032**: Si las fuentes no responden, el sistema MUST mostrar las últimas alertas guardadas con
  su fecha de lectura.

**Social y reputación**

- **FR-033**: Los donantes MUST poder seguir misiones y ver un feed con su estado y resultados.
- **FR-034**: Cada piloto MUST tener un perfil público con vuelos hechos, hectáreas mapeadas,
  porcentaje de entregas a tiempo y sello de licencia.

**Depósito en garantía**

- **FR-037**: Los fondos de cada misión MUST quedar en un depósito en garantía verificable
  públicamente. Solo pueden salir hacia el piloto asignado (por las partes que correspondan) o de
  vuelta a cada aportante (el creador y los donantes).
- **FR-040** (cambio 2026-11-27): Cuando una misión falla (nadie la tomó a tiempo, o el ortomosaico no
  llegó), el sistema MUST devolver de inmediato su parte al creador, y a cada donante cuando terminan sus
  72 h para pasar el aporte como bono a otra misión cercana. Ningún fondo queda sin salida automática.
- **FR-038**: Cualquier persona MUST poder ejecutar las reglas de plazo vencido (vencimientos,
  auto-aprobación y reembolsos) sin depender de la plataforma.
- **FR-039**: Las misiones que no son de demo MUST usar exactamente los plazos de FR-024. Las de
  demo MAY usar plazos cortos y MUST mostrarse marcadas como "demo".

**Demo**

- **FR-035**: El sistema MUST incluir un conjunto de datos de ejemplo cargable (misiones, donantes,
  el ortomosaico real del fundador y alertas guardadas) que permita hacer la demo completa sin
  depender de servicios externos en vivo.
- **FR-036**: La interfaz MUST estar en español.

### Key Entities *(include if feature involves data)*

- **Usuario**: persona con sesión. Puede ser creador, donante o piloto. Tiene estado de identidad
  verificada y, opcionalmente, sello de licencia.
- **Misión**: tipo (reporte rápido o mapeo), área o polígono, hectáreas, parámetros de vuelo (solo
  mapeo), descripción, meta en USD, estado, plazos activos, creador, piloto asignado, si exige
  licencia, alerta de origen (opcional).
- **Donación**: donante, misión, monto, medio de pago, estado (confirmada o reembolsada,
  reasignada), enlace de verificación.
- **Entrega**: misión, piloto, parte (única, crudas u ortomosaico), archivos con su huella, nota,
  estado de revisión, motivo de rechazo, número de intento.
- **Pago**: misión, piloto, parte, monto, estado, enlace de verificación.
- **Reembolso o reasignación**: donación de origen, monto, misión de destino si se reasigna, enlace
  de verificación.
- **Evento de trazabilidad**: misión, tipo de evento, datos del evento, fecha, estado de
  verificación, enlace público.
- **Alerta oficial**: fuente, tipo de peligro, zona, fecha del aviso, fecha de lectura, enlace.
- **Perfil de piloto**: estadísticas derivadas de sus misiones y sello de licencia.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un donante sin experiencia cripto completa una donación en menos de 2 minutos, desde
  que abre la misión.
- **SC-002**: El 100 % de las donaciones, entregas, aprobaciones, pagos y reembolsos aparecen en la
  línea de tiempo pública con un enlace verificable en menos de 1 minuto.
- **SC-003**: En el 100 % de las misiones, donado = pagado + reembolsado + retenido, en cualquier
  momento.
- **SC-004**: El flujo completo de la demo (alerta → misión → donación → toma → entrega de crudas →
  pago 1 → ortomosaico → pago 2) se completa en vivo en menos de 5 minutos.
- **SC-005**: El 100 % de los plazos vencidos se aplican dentro de los 5 minutos siguientes al
  vencimiento, sin ningún pago ni reembolso duplicado.
- **SC-006**: Un usuario crea una misión desde una alerta en menos de 1 minuto.
- **SC-007**: La demo completa funciona con las fuentes de alertas y la conexión de pagos externa
  desactivadas, usando los datos de respaldo.
- **SC-008**: Un juez o donante puede verificar en el registro público cualquier pago de la demo
  en menos de 30 segundos desde la página de la misión.
- **SC-009**: El 100 % de los intentos de mover fondos de una misión hacia una cuenta que no es la
  del piloto asignado ni la de un donante registrado son rechazados, y eso se puede verificar en el
  registro público.

## Assumptions

- Alcance: demo de hackathon con fondos de prueba. No se mueve dinero real.
- Dependencias elegidas por el usuario: Pollar para identidad, donaciones, verificación de
  identidad, cobros y comisiones patrocinadas; Supabase para datos y archivos; Firecrawl para leer
  alertas; un programa propio en Solana devnet como depósito en garantía y registro público
  verificable; Vercel para publicar la web.
- Si los medios de pago locales de Perú no funcionan en el entorno de pruebas del proveedor, el paso
  de pago en soles se simula y la transferencia en el registro público se hace de verdad.
- Los fondos de cada misión quedan en un depósito en garantía de un programa onchain (requisito de
  la hackathon). Solo pueden salir hacia el piloto asignado o de vuelta a los donantes. Un operador
  de la plataforma ejecuta las acciones en nombre de los usuarios, porque sus cuentas no firman
  instrucciones propias. Esto deja confianza en el operador en dos puntos: la aprobación del
  creador y la asignación del piloto. En ningún caso el operador puede quedarse con los fondos.
- Las misiones de demo usan plazos cortos (minutos), porque el reloj de la red de pruebas no se
  puede adelantar. Siempre se muestran marcadas como "demo".
- Los montos se expresan en USD (dólar digital; en la implementación, USD = USDC), con su
  equivalente aproximado en soles.
- La plataforma no procesa ortomosaicos; el piloto los procesa con su propio software y sube una
  versión web dentro del tamaño máximo admitido. El archivo a resolución completa puede ir como
  enlace externo, con su huella registrada.
- Un piloto por misión. El reparto de zonas grandes entre varios pilotos, las disputas completas,
  las comisiones de la plataforma, la app móvil y la participación de ONGs y municipalidades quedan
  fuera de esta feature (roadmap).
- La verificación de licencias la hace manualmente un revisor de la plataforma.
- Fuentes de alertas candidatas: SENAMHI, INDECI/COEN y CENEPRED. Se usan las 2 o 3 que se puedan
  leer de forma confiable.
- Los usuarios tienen conexión a internet suficiente para subir archivos de hasta el tamaño máximo.
