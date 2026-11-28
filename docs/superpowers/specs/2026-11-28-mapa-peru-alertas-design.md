# Mapa solo de Perú y alertas al crear una misión (diseño corto)

## Intención

Quien crea una misión debe encontrar rápido dónde dibujar el área. Hoy el mapa de creación solo muestra el satélite,
y todos los mapas dejan desplazarse por el mundo entero.

## Objetivos

- Todos los mapas se quedan en Perú: no se puede salir del territorio ni alejar el zoom más allá del país.
- El mapa de "Crear misión" muestra las alertas oficiales que la app ya guarda (INDECI y SENAMHI), con el mismo
  estilo que el mapa de inicio.
- Al tocar una alerta en el mapa de creación, "Usar esta alerta" prellena la misión, igual que hoy "Crear misión
  aquí" desde el inicio: tipo, título, descripción y un cuadrado de 50 ha alrededor.

## No objetivos

- Puntos críticos oficiales precisos (ANA, INGEMMET): no hay una descarga directa. Queda para cuando haya datos.
- Oscurecer lo que está fuera de Perú (exige el contorno del país).
- Mostrar las misiones existentes en el mapa de creación.

## Enfoques considerados

1. **Alertas de la app en el mapa de creación (elegido).** Se puede hacer ya con los datos existentes. Su ubicación
   es aproximada (el centro de la provincia o del departamento), y las alertas de SENAMHI sin coordenadas no aparecen.
2. Puntos críticos oficiales precisos (ANA o INGEMMET): más útiles, pero sin una fuente que se pueda descargar hoy.

## Cómo

- `components/map/MapImpl.tsx`: una constante `PERU_BOUNDS` (más o menos lat −18.6 a 0.2, lng −81.6 a −68.4) que
  se aplica a todos los `MapContainer` con `maxBounds`, `maxBoundsViscosity: 1` y `minZoom: 5`.
- Las marcas de alerta pasan a un componente compartido entre `MissionsMap` y `DrawAreaMap`, que recibe
  `alerts` y `onAlert` opcionales.
- `app/missions/new/page.tsx` carga las alertas con la misma consulta que el inicio. La lógica que hoy prellena
  desde `alertId` pasa a una función que también usa "Usar esta alerta".

## Decisiones del implementador

- Que tocar una alerta mientras se dibuja no rompa el dibujo: el clic debe seguir llegando a la herramienta de dibujo.
- El texto exacto del popup.
