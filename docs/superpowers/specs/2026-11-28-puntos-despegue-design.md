# Puntos de despegue sugeridos (diseño corto)

Fecha: 2026-11-28.

## Intención

Quien crea la misión conoce la zona y sabe desde dónde conviene despegar: un punto algo alto y seguro, no el fondo de
una quebrada. La app guarda ese conocimiento como **sugerencia** para el piloto. **El piloto decide** dónde despega:
ve las sugerencias y elige en campo o en la vista previa de su app de vuelo.

## Objetivos

- Al crear la misión, el creador puede marcar en el mapa **de 0 a 3 puntos de despegue sugeridos**, cada uno con una
  nota corta opcional (por ejemplo, "plaza del caserío, acceso por trocha"). No es obligatorio.
- En la página de la misión, los puntos aparecen en el mapa del área con su nota y un enlace "Cómo llegar"
  (Google Maps), para que el piloto pueda ir hasta ahí.

## No objetivos

- Calcular o validar la elevación del punto. El usuario lo descartó: alcanza con mostrar las sugerencias.
- Que el piloto registre en la app desde dónde despegó.
- Meter los puntos en el KML del plan. DJI Pilot 2 da error con KML de varios elementos, así que el plan sigue siendo
  solo el polígono.

## Enfoques considerados

1. **Solo sugerencias del creador (elegido por el usuario).**
2. Sugerencias con un aviso de altura según la elevación del terreno. Descartado: la decisión es del piloto.

## Cómo

- Migración `0010_takeoff_points.sql`: `missions.takeoff_points jsonb not null default '[]'`, una lista de
  `{ lat, lng, note? }`.
- `POST /api/missions` acepta `takeoffPoints` (como máximo 3, dentro de Perú, nota de hasta 80 caracteres).
- Mapa de creación: la barra de dibujo suma la herramienta de marcador. Un marcador agrega un punto (hasta 3; es
  arrastrable) y un polígono sigue siendo el área. Debajo del mapa se listan los puntos, con un campo para la nota y un
  botón para quitarlos.
- `AreaMap` (página de la misión) muestra los puntos con un ícono propio y un popup con la nota y "Cómo llegar".
- Los textos nuevos van por `t()` y `lib/i18n/en.ts`.

## Decisiones tomadas por Claude (revisar)

- Como máximo 3 puntos, y la nota de hasta 80 caracteres.
- "Cómo llegar" abre Google Maps con la ruta hasta el punto.
- Los puntos quedan fuera del KML, para no romper la importación en DJI Pilot 2.
