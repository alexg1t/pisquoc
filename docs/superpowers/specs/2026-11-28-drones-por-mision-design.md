# Drones permitidos por misión y plan de vuelo según el dron

Fecha: 2026-11-28. Rama: `001-pisquoc-mvp`.

## Intención

El creador necesita imágenes con cierta calidad para su equipo. Un dron con peor cámara o sin la precisión adecuada no le
sirve, aunque el vuelo se complete. Por eso al crear una misión puede limitar los drones permitidos o dejarla libre.
Además, el plan de vuelo que descarga el piloto tiene que poder abrirse en la app con la que vuela su dron, y no ser
un KML genérico.

## Objetivos

- Al crear una misión, el creador elige los **drones permitidos** de una lista de modelos, o **Libre**, que es el
  valor por defecto. Junto a cada modelo ve la **resolución aproximada** (cm/píxel) a la altura de la misión.
- El piloto declara **sus drones** en "Mi panel".
- **Tomar la misión** exige tener al menos un dron permitido. El piloto elige con cuál vuela, y esa elección queda
  guardada en la misión.
- La **descarga del plan de vuelo** depende de ese dron:
  - **Matrice (DJI Pilot 2):** el KML del polígono que ya existe. Pilot 2 calcula las líneas con su cámara.
  - **Air 2S:** un **CSV de Litchi** con la cuadrícula calculada por la app (cámara del Air 2S, altura y traslapes
    de la misión), y además el KML del polígono para quien use Dronelink o lo pase a mano.

## No objetivos

- DJI Air 3S y otros drones de DJI Fly con el truco no oficial de reemplazar el KMZ (descartado por ahora).
- Verificar que el piloto tiene realmente el dron. Se le cree, como pasa hoy con la licencia antes de que la revise
  un admin.
- Pedir la calidad como un número ("necesito 3 cm/píxel"). Se eligen modelos y se muestra su resolución.
- Seguimiento del terreno. La altura del CSV es relativa al punto de despegue.
- Cambios en el programa onchain. Todo esto vive fuera de la cadena.

## Antigoals

- Que un piloto se quede fuera de una misión **libre** por no haber declarado drones.
- Que un plan de Litchi descargado salga mal calculado y produzca un ortomosaico con huecos (traslape menor al
  pedido). En la duda, se usan más líneas, no menos.

## Restricciones

- Litchi admite como máximo **99 waypoints** por misión.
- Litchi en el Air 2S funciona solo en Android y con un control que admita apps de terceros. La misión depende de la
  conexión con el control.
- DJI Pilot 2 importa un solo polígono por archivo KML. Lo de hoy ya cumple.

## Enfoques considerados

**Cómo se limita la calidad**
1. **Lista de modelos, con la resolución visible (elegido).** Es simple para el creador y fácil de verificar al
   tomar la misión. La calidad se ve con números.
2. Pedir una resolución mínima y que la app deduzca los modelos. Es más preciso, pero obliga al creador a pensar en
   cm/píxel y además depende de la altura.

**Plan de vuelo para el Air 2S** (decisión delegada: "toma la mejor decisión")
1. **CSV de Litchi con la cuadrícula calculada, más el KML del polígono (elegido).** Litchi es la app más usada con
   el Air 2S y su CSV es simple. El KML cubre Dronelink, que genera su propia cuadrícula desde el polígono, y el
   vuelo a mano.
2. Solo el KML (Dronelink calcula todo). Es lo más simple, pero Dronelink es de pago y no se puede guardar en el dron.
3. Solo una guía para volar a mano. Sale peor calidad y depende de la habilidad del piloto.

## Diseño

### Catálogo de drones (`lib/drones.ts`)

Es una tabla fija en código; agregar un modelo es agregar una fila. Cada fila tiene `id`, nombre, la app de vuelo y
los datos de la cámara para fotogrametría: ancho y alto del sensor (mm), distancia focal real (mm) y ancho y alto de
la imagen (px).

| id | Modelo | App | Sensor (mm) | Focal (mm) | Imagen (px) |
|---|---|---|---|---|---|
| `air2s` | DJI Air 2S | Litchi / Dronelink | 13.2 × 8.8 | 8.4 | 5472 × 3648 |
| `m4e` | DJI Matrice 4E (cámara gran angular) | DJI Pilot 2 | 17.3 × 13.0 | 12.3 | 5280 × 3956 |
| `m350p1` | DJI Matrice 350 RTK + Zenmuse P1 (35 mm) | DJI Pilot 2 | 35.9 × 24.0 | 35 | 8192 × 5460 |

Las especificaciones son aproximadas: hay que verificarlas con la ficha de DJI antes de publicar. Resolución:
`GSD (cm/px) = altura(m) × sensor_ancho(mm) × 100 / (focal(mm) × imagen_ancho(px))`. A 80 m da unos 2,3 cm/px para
el Air 2S, 2,1 para el M4E y 1,0 para el M350 con P1.

### Datos (migración `0009_drones.sql`)

- `profiles.drones text[] not null default '{}'`: los ids del catálogo.
- `missions.allowed_drones text[]`: `null` significa libre.
- `missions.pilot_drone text`: el dron con el que se tomó la misión.
- Los ids se validan contra el catálogo en la API, no en la base, para que agregar un modelo no exija una migración.
- `missions` se lee directamente (grant a nivel de tabla en `0005_grants.sql`), así que las columnas nuevas quedan
  visibles sin tocar nada más. `profiles` sigue cerrada: el piloto ve sus drones en el perfil que devuelve
  `/api/session` (`select *`). Hay que agregar `drones` al tipo `Profile` del cliente
  (`components/providers/session.tsx`) y del servidor (`lib/auth.ts`).
- `allowed_drones` no se edita después de crear la misión.
- `pilot_drone` se sobrescribe en cada toma. Si la misión vuelve a quedar disponible (el piloto no entregó a tiempo),
  el valor viejo queda guardado pero no se usa: las descargas por dron solo se muestran al piloto actual
  (`pilot_id`).

### API

- `POST /api/missions`: acepta `allowedDrones?: string[]`. Vacío o ausente equivale a libre. Ids del catálogo.
- `PUT /api/profile/drones` (nueva, junto a `profile/role` y `profile/license`): recibe `{ drones: string[] }` y
  devuelve el perfil.
- `POST /api/missions/:id/take`: acepta `drone?: string`. Si la misión está restringida, el dron tiene que estar en
  `allowed_drones` y en `profile.drones`. Si no, responde 403 `DRONE_NOT_ALLOWED` con el mensaje "Esta misión pide:
  <modelos>. Agrega tu dron en Mi panel". Si no se manda `drone` y el piloto tiene exactamente un dron válido, se usa
  ese. En una misión libre el dron es opcional. Se guarda en `pilot_drone`.
- `GET /api/missions/:id/plan?format=kml|litchi`: reemplaza a `/kml`, que queda como alias de `format=kml`.
  - `kml`: igual que hoy.
  - `litchi`: solo para misiones de mapeo. Genera el CSV con la cámara del `air2s`. Si la cuadrícula pasa de 99
    waypoints, responde 422 con el mensaje "El área es muy grande para una misión de Litchi: usa el KML con
    Dronelink o divide el área".

### Cuadrícula de Litchi (`lib/geo/grid.ts`)

1. Proyectar el polígono a metros en un plano local (equirectangular centrado en el centroide; alcanza para áreas de
   unos pocos km).
2. Huella de la foto en el suelo: `ancho = altura × sensor_ancho / focal`, `largo = altura × sensor_alto / focal`.
3. Separación entre líneas: `ancho × (1 − traslape_lateral)`. Distancia entre fotos: `largo × (1 − traslape_frontal)`.
4. Orientar las líneas según el lado más largo del rectángulo mínimo que contiene el polígono. Recortar cada línea
   contra el polígono; si una línea queda en varios tramos, cada tramo cuenta. Recorrer las líneas en zigzag.
5. Extender cada línea media huella más allá del borde, para no perder traslape en los extremos.
6. Waypoints en los extremos de cada tramo, con pitch del gimbal −90°, altura relativa al despegue y
   `photo_distinterval` igual a la distancia entre fotos.
7. Velocidad: que entre dos fotos pasen al menos 2,5 s (`distancia_entre_fotos / 2.5`), con un tope de 10 m/s.

El encabezado del CSV es el de Litchi Mission Hub: `latitude,longitude,altitude(m),heading(deg),curvesize(m),
rotationdir,gimbalmode,gimbalpitchangle,actiontype1,actionparam1,…,actiontype15,actionparam15,altitudemode,speed(m/s),
poi_latitude,poi_longitude,poi_altitude(m),poi_altitudemode,photo_timeinterval,photo_distinterval`.

Una prueba (`grid.test.ts`) comprueba lo siguiente sobre un cuadrado conocido: el número de líneas coincide con la
separación, todos los waypoints quedan a no más de media huella fuera del polígono, y el recorrido alterna sentidos.

### UI

- **Crear misión:** una sección "Drones permitidos" con la opción "Libre" (por defecto) y casillas por modelo. Cada
  casilla muestra "≈ X cm/px a Y m". En reportes rápidos se usa la altura por defecto (80 m) y se aclara que es una
  referencia.
- **Mi panel (piloto):** una sección "Mis drones" con casillas del catálogo. Se guarda al marcar.
- **Página de la misión:** muestra "Drones permitidos: …" o "Cualquier dron".
  - **Tomar misión:** si el piloto tiene más de un dron permitido, elige cuál en un selector junto al botón. Si no
    tiene ninguno, el botón queda deshabilitado con el motivo y un enlace a "Mi panel".
  - **Descargas (solo mapeo):** con `pilot_drone`, para el piloto asignado, los botones del dron: Air 2S muestra
    "Plan para Litchi (CSV)" y "KML para Dronelink o a mano"; Matrice muestra "KML para DJI Pilot 2". Para los demás
    usuarios, el KML del polígono como hoy, para revisar el área.

## Decisiones tomadas por Claude (revisar)

- Modelos Matrice del catálogo: Matrice 4E y Matrice 350 RTK + Zenmuse P1. Otros (M30, M300, Mavic 3 Enterprise) se
  agregan como filas.
- En los reportes rápidos, la resolución se muestra a 80 m como referencia.
- Mínimo de 2,5 s entre fotos y velocidad tope de 10 m/s en el CSV.
- Las líneas se extienden media huella más allá del borde.
- Más de 99 waypoints: error con una alternativa, en vez de dividir en varios archivos.

## Lo que queda al implementador

- El texto exacto de los mensajes y etiquetas.
- Dónde exactamente se guarda "Mis drones" (la ruta de perfil existente o una nueva).
- Cómo se distribuyen los waypoints si un tramo queda muy corto (menos de una distancia entre fotos): se puede omitir.

## Verificación manual pendiente (usuario)

- Importar un CSV generado en Litchi Mission Hub y comprobar que la cuadrícula y la distancia entre fotos aparecen
  bien.
- Importar el KML en DJI Pilot 2 con un Matrice. Ya se espera que funcione.
