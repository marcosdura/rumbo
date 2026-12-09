// Buscar "cerca de" una localidad (ciudad, pueblo, balneario o paraje): el
// buscador la sugiere (GET /localities/suggest) y la búsqueda lleva su slug
// en la URL (/search?near=la-pedrera). El backend trae los lugares a menos de
// radius_km, los más cercanos primero.
import { api } from "@/lib/api"
import { distanceKm } from "@/lib/elevation"

export type Locality = {
  slug: string
  name: string
  department: string
  kind: string
  lat: number
  lng: number
  radius_km?: number
}

export const NEAR_PARAM = "near"

// Lo que es cada una, para la sugerencia ("Balneario" no lo distingue
// OpenStreetMap: un balneario es un pueblo o un barrio).
const KIND_LABELS: Record<string, string> = {
  city: "Ciudad", town: "Ciudad", village: "Pueblo", suburb: "Barrio", hamlet: "Paraje", locality: "Paraje",
}
export const kindLabel = (kind: string) => KIND_LABELS[kind] ?? "Localidad"

// Una sola vez por localidad: la piden el buscador y la página a la vez.
const cache = new Map<string, Promise<Locality | null>>()

export function getLocality(slug: string): Promise<Locality | null> {
  let found = cache.get(slug)
  if (!found) {
    found = api.get<Locality>(`/localities/${encodeURIComponent(slug)}`)
      .then(({ data }) => data)
      .catch(() => {
        cache.delete(slug)  // que se pueda reintentar
        return null
      })
    cache.set(slug, found)
  }
  return found
}

// "a 4 km de La Pedrera" (a menos de 1 km: "a 600 m").
export function distanceLabel(spot: { [key: string]: unknown }, loc: Pick<Locality, "lat" | "lng" | "name">): string | null {
  if (typeof spot.lat !== "number" || typeof spot.lng !== "number") return null
  const km = distanceKm([loc.lat, loc.lng], [spot.lat, spot.lng])
  const meters = Math.max(100, Math.round(km * 10) * 100)
  if (meters < 1000) return `a ${meters} m de ${loc.name}`
  // Con una coma decimal hasta 10 km ("a 4,5 km"), sin ",0".
  const amount = km < 9.95 ? km.toFixed(1).replace(/\.0$/, "").replace(".", ",") : String(Math.round(km))
  return `a ${amount} km de ${loc.name}`
}
