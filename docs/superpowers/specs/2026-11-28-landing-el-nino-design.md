# Landing para jueces y donantes, con El Niño en vivo

Fecha: 2026-11-28.

## Intención

La portada hoy es un título, el mapa y la lista de misiones. Un juez o un donante que entra no ve el problema, ni cómo
funciona, ni por qué se puede confiar. La landing tiene que mostrar en segundos:

1. que el riesgo es real y actual (El Niño costero extraordinario está activo ahora, en noviembre de 2026);
2. cómo funciona PisquOC;
3. qué garantiza Solana y cuánto dinero se movió de verdad.

Público principal: **jueces y donantes** (elegido por el usuario). Comunidades y municipios no son el foco de este
cambio.

## Objetivos

- **Franja de El Niño en vivo** arriba de todo: el estado oficial del ENFEN (por ejemplo, "Alerta de El Niño
  Costero"), el número y la fecha del comunicado, un resumen de 1 o 2 frases y un enlace al comunicado. Se actualiza
  sola y no queda vieja.
- **El problema:** 3 cifras con su fuente y su fecha, siempre visibles.
- **Cómo funciona:** 4 pasos (crear y pagar, el piloto vuela, aprobar, pago al piloto) con un ícono cada uno.
- **Verificable en Solana:** USDC en depósito ahora, USDC pagado a pilotos y misiones pagadas, calculados desde
  `missions` (el reflejo de la cadena). También tres garantías del programa y un enlace al programa en el explorer.
- El mapa y la lista de misiones siguen como hoy, después de estas secciones.
- Todo en español e inglés, como el resto de la app.

## No objetivos

- Contenido para comunidades ("cómo pido un vuelo" paso a paso, en lenguaje simple).
- Series históricas o gráficos de emergencias.
- Leer otras fuentes para la franja de El Niño (SENAMHI, NOAA).

## Enfoques considerados

1. **A. Ampliar la portada, con El Niño en vivo (elegido por el usuario).**
2. B. Una página aparte "Cómo funciona": los evaluadores tienden a no abrirla.
3. C. Como A, con El Niño escrito a mano: queda viejo con el próximo comunicado (30 de noviembre de 2026).

## Diseño

### Estado del ENFEN

Probado el 2026-11-28: `curl` recibe 403 de enfen.imarpe.gob.pe, pero Firecrawl lee la página.

1. `scrape("https://enfen.imarpe.gob.pe/comunicados/", formats: ["links"])` devuelve el enlace de descarga del último
   comunicado (`/download/comunicado-oficial-enfen-n-20-2026/...`).
2. `scrape(<pdf>, formats: [json])` con un esquema Zod devuelve `{ number, issued_on, status, summary_es, summary_en,
   next_on }`. En la prueba devolvió `20-2026`, `2026-11-13`, "Alerta de El Niño Costero", los resúmenes y
   `2026-11-30`.

- Código en `lib/firecrawl/enfen.ts`, junto a `alerts.ts`.
- Migración `0011_climate_status.sql`: tabla `climate_status` con `number` (único), `issued_on`, `status`,
  `summary_es`, `summary_en`, `next_on`, `url` y `checked_at`, más un `insert` inicial con el comunicado 20-2026 para
  que la franja nunca salga vacía. Lectura pública igual que `alerts`: RLS, una política `select` para `anon` y
  `authenticated`, y `grant select` (en `0005_grants.sql` los grants son explícitos por tabla).
- `/api/cron/alerts`, que ya corre cada hora, consulta también el ENFEN, pero como máximo cada 6 horas (los
  comunicados salen cada dos semanas y así se ahorran créditos de Firecrawl). Para saber cuándo fue la última
  consulta se usa `checked_at` del comunicado más reciente: si el número ya existe, solo se actualiza `checked_at`.
  Primero se lee el enlace de la lista (barato); el PDF solo se lee si el número es nuevo. Si algo falla, se conserva
  el último comunicado y el informe del cron registra el error.
- La franja usa el comunicado más reciente por `issued_on`. El color depende del estado: alerta en naranja, vigilancia
  en amarillo y "no activo" en neutro, según si el texto contiene "Alerta" o "Vigilancia".

### Cifras del problema (fijas, con fuente)

En `lib/landing/facts.ts`, cada una con el texto en español (que también es la clave de `t()`), la fuente, la URL y la
fecha de corte:

| Cifra | Fuente |
|---|---|
| Niño Costero 2017: más de 1,1 millones de afectados, 231 874 damnificados y 143 fallecidos | SINPAD/INDECI al 17-05-2017, citado por la OPS ([paho.org](https://www.paho.org/es/peru/emergencia-por-impacto-fenomeno-nino-costero-peru-2017)) |
| Lluvias 2024-2025: 7 056 emergencias, 112 310 damnificados y 94 fallecidos | COEN-INDECI al 31-03-2025 ([Exitosa](https://www.exitosanoticias.pe/actualidad/lluvias-peru-dejan-mas-112-mil-afectados-94-fallecidos-miles-viviendas-danadas-n148366/amp)) |
| El Niño costero 2026-2027, hoy | La franja del ENFEN en vivo (más arriba), con el enlace al comunicado |

Las dos cifras fijas se confirmaron en su fuente el 2026-11-28. Se descartó "US$ 3 100 millones en pérdidas (2017)"
porque no aparece en el texto del artículo citado.

### Cómo funciona

Cuatro tarjetas en fila (en columna en móvil), con íconos de `lucide-react`, que ya está instalado:

1. **Crear y pagar:** el creador dibuja el área o parte de una alerta, y paga el vuelo en USDC al depósito.
2. **Un piloto vuela:** con identidad verificada y el dron adecuado; descarga el plan de vuelo para su dron.
3. **Entrega y aprobación:** la huella de las imágenes queda onchain; el creador aprueba, o se auto-aprueba a las 72 h.
4. **Pago verificable:** el programa paga al piloto o devuelve el dinero. Cada paso tiene su transacción pública.

### Verificable en Solana

- Tres cifras en vivo desde `missions`: en depósito ahora (`funded − paid − refunded`), pagado a pilotos (`paid`) y
  misiones pagadas.
- Tres garantías, en frases cortas: el dinero solo va al piloto asignado o vuelve a quien pagó; los plazos los impone
  el reloj de Solana y cualquiera puede ejecutarlos; cada movimiento enlaza a su transacción.
- Un enlace "Ver el programa en el explorer".

### Orden de la portada

Franja de El Niño → portada actual (título, texto y botones) → El problema → Cómo funciona → Verificable en Solana →
mapa → misiones. Las tres cifras actuales de la portada (misiones, alertas, pagadas) se mantienen.

## Decisiones tomadas por Claude (revisar)

- Consultar el ENFEN como máximo cada 6 horas.
- Un `insert` inicial con el comunicado 20-2026, para que la franja no aparezca vacía.
- Tres cifras del problema; la cuarta "cifra" es la franja de El Niño en vivo.
- El color de la franja se decide por palabras clave del estado.

## Lo que queda al implementador

- El texto exacto de los títulos y las tarjetas (en español y en inglés).
- La forma exacta de la franja en móvil.
