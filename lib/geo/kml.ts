import type { Polygon } from "geojson";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** KML de un polígono para importar en apps de vuelo (DJI, Litchi, etc.). */
export function polygonToKml(name: string, poly: Polygon, altitudeM?: number | null): string {
  const coords = poly.coordinates[0].map(([lng, lat]) => `${lng},${lat},0`).join(" ");
  const desc = altitudeM ? `<description>Altura sugerida: ${altitudeM} m</description>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${esc(name)}</name>
    <Placemark>
      <name>${esc(name)}</name>${desc}
      <Polygon>
        <outerBoundaryIs><LinearRing><coordinates>${coords}</coordinates></LinearRing></outerBoundaryIs>
      </Polygon>
    </Placemark>
  </Document>
</kml>
`;
}
