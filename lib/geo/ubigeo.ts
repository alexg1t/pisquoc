// Centroides aproximados de las capitales de departamento de Perú (y algunas provincias).
// ponytail: nivel departamento/provincia, no distrito. Si hace falta precisión, cargar el
// dataset de ubigeos del INEI (centroides por distrito) en ubigeo-centroids.json.

type Place = { ubigeo: string; department: string; province?: string; lat: number; lng: number };

const PLACES: Place[] = [
  { ubigeo: "01", department: "Amazonas", lat: -6.23, lng: -77.87 },
  { ubigeo: "02", department: "Áncash", lat: -9.53, lng: -77.53 },
  { ubigeo: "03", department: "Apurímac", lat: -13.64, lng: -72.88 },
  { ubigeo: "04", department: "Arequipa", lat: -16.41, lng: -71.54 },
  { ubigeo: "05", department: "Ayacucho", lat: -13.16, lng: -74.22 },
  { ubigeo: "06", department: "Cajamarca", lat: -7.16, lng: -78.51 },
  { ubigeo: "07", department: "Callao", lat: -12.06, lng: -77.12 },
  { ubigeo: "08", department: "Cusco", lat: -13.53, lng: -71.97 },
  { ubigeo: "09", department: "Huancavelica", lat: -12.79, lng: -74.97 },
  { ubigeo: "10", department: "Huánuco", lat: -9.93, lng: -76.24 },
  { ubigeo: "11", department: "Ica", lat: -14.07, lng: -75.73 },
  { ubigeo: "12", department: "Junín", lat: -12.07, lng: -75.2 },
  { ubigeo: "13", department: "La Libertad", lat: -8.11, lng: -79.03 },
  { ubigeo: "14", department: "Lambayeque", lat: -6.77, lng: -79.84 },
  { ubigeo: "15", department: "Lima", lat: -12.05, lng: -77.04 },
  { ubigeo: "16", department: "Loreto", lat: -3.75, lng: -73.25 },
  { ubigeo: "17", department: "Madre de Dios", lat: -12.59, lng: -69.19 },
  { ubigeo: "18", department: "Moquegua", lat: -17.19, lng: -70.93 },
  { ubigeo: "19", department: "Pasco", lat: -10.68, lng: -76.26 },
  { ubigeo: "20", department: "Piura", lat: -5.19, lng: -80.63 },
  { ubigeo: "21", department: "Puno", lat: -15.84, lng: -70.02 },
  { ubigeo: "22", department: "San Martín", lat: -6.03, lng: -76.97 },
  { ubigeo: "23", department: "Tacna", lat: -18.01, lng: -70.25 },
  { ubigeo: "24", department: "Tumbes", lat: -3.57, lng: -80.45 },
  { ubigeo: "25", department: "Ucayali", lat: -8.38, lng: -74.55 },
  { ubigeo: "1501", department: "Lima", province: "Lima", lat: -12.05, lng: -77.04 },
  { ubigeo: "1507", department: "Lima", province: "Huarochirí", lat: -11.84, lng: -76.39 },
  { ubigeo: "0801", department: "Cusco", province: "Cusco", lat: -13.53, lng: -71.97 },
  { ubigeo: "2001", department: "Piura", province: "Piura", lat: -5.19, lng: -80.63 },
  { ubigeo: "0401", department: "Arequipa", province: "Arequipa", lat: -16.41, lng: -71.54 },
];

const norm = (s?: string | null) =>
  (s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/**
 * Busca la provincia; si no está, el departamento; si no, prueba la provincia como departamento
 * (algunas fuentes ponen el departamento en otro campo). Si nada coincide: null (sin punto).
 */
export function locate(department?: string | null, province?: string | null): Place | null {
  return lookup(department, province) ?? lookup(province, null);
}

function lookup(department?: string | null, province?: string | null): Place | null {
  const d = norm(department);
  if (!d) return null;
  const p = norm(province);
  return (
    (p && PLACES.find((x) => norm(x.department) === d && norm(x.province) === p)) ||
    PLACES.find((x) => norm(x.department) === d && !x.province) ||
    null
  );
}
