// Catálogo de drones que una misión puede exigir. Agregar un modelo = agregar una fila.
// ponytail: especificaciones aproximadas de cámara; confirmar con la ficha de DJI antes de publicar.

export type Drone = {
  id: string;
  name: string;
  /** App con la que se vuela el plan de mapeo. */
  app: "litchi" | "pilot2";
  /** Sensor (mm), distancia focal real (mm) e imagen (px) para fotogrametría. */
  sensorW: number;
  sensorH: number;
  focal: number;
  imageW: number;
};

export const DRONES: Drone[] = [
  { id: "air2s", name: "DJI Air 2S", app: "litchi", sensorW: 13.2, sensorH: 8.8, focal: 8.4, imageW: 5472 },
  { id: "m4e", name: "DJI Matrice 4E", app: "pilot2", sensorW: 17.3, sensorH: 13.0, focal: 12.3, imageW: 5280 },
  { id: "m350p1", name: "DJI Matrice 350 RTK + Zenmuse P1", app: "pilot2", sensorW: 35.9, sensorH: 24.0, focal: 35, imageW: 8192 },
];

export const DRONE_IDS = DRONES.map((d) => d.id) as [string, ...string[]];
export const droneById = (id: string | null | undefined) => DRONES.find((d) => d.id === id);
export const droneNames = (ids: string[]) => ids.map((id) => droneById(id)?.name ?? id).join(", ");

/** Resolución en el suelo (cm/píxel) a una altura dada. */
export const gsdCm = (d: Drone, altitudeM: number) => (altitudeM * d.sensorW * 100) / (d.focal * d.imageW);

/** Drones del piloto que sirven para la misión (`allowed` null = libre: cualquiera de los suyos). */
export const usableDrones = (allowed: string[] | null, mine: string[]) => (allowed ? mine.filter((id) => allowed.includes(id)) : mine);
