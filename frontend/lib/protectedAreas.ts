// Las áreas protegidas del mapa del buscador: los límites vienen de
// public/areas-protegidas.json (lo arma backend/scripts/areas_protegidas_osm.py)
// y se bajan recién al prender la capa.
import { pointAnchor } from "@/lib/blog"

export type ProtectedArea = {
  slug: string
  name: string
  category: string
  department: string
  hectares: number | null
  summary: string
  lat: number
  lng: number
  // Sin contorno: lat/lng es una ubicación aproximada.
  rings?: [number, number][][]
}

export const AREAS_URL = "/areas-protegidas.json"
// El país entero, con las islas y el mar protegido.
export const URUGUAY_BOUNDS: [[number, number], [number, number]] = [[-35.15, -58.5], [-30.05, -53.05]]
// La guía del blog: cada área es un punto de su mapa, con el mismo id. El
// link sale solo cuando la nota está publicada.
export const GUIDE_SLUG = "parques-y-areas-protegidas-de-uruguay"
export const guideHref = (area: ProtectedArea) => `/blog/${GUIDE_SLUG}#${pointAnchor(area.slug)}`

export const NEAR_KM = 15

function km(a: [number, number], b: [number, number]): number {
  const dy = (a[0] - b[0]) * 111.2
  const dx = (a[1] - b[1]) * 111.2 * Math.cos(((a[0] + b[0]) / 2) * Math.PI / 180)
  return Math.hypot(dx, dy)
}

// Par-impar sobre todos los contornos: un agujero queda afuera.
function contains(rings: [number, number][][], [lat, lng]: [number, number]): boolean {
  let inside = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [yi, xi] = ring[i], [yj, xj] = ring[j]
      if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
    }
  }
  return inside
}

// 0 = adentro. Al borde se mide por sus vértices (alcanza para ordenar).
export function distanceToArea(area: ProtectedArea, point: [number, number]): number {
  if (!area.rings?.length) return km([area.lat, area.lng], point)
  if (contains(area.rings, point)) return 0
  return Math.min(...area.rings.flat().map(v => km(v, point)))
}

export function spotsNear<S extends { lat: number; lng: number }>(area: ProtectedArea, spots: S[]): S[] {
  return spots
    .map(spot => ({ spot, d: distanceToArea(area, [spot.lat, spot.lng]) }))
    .filter(s => s.d <= NEAR_KM)
    .sort((a, b) => a.d - b.d)
    .map(s => s.spot)
}

export const hectaresLabel = (ha: number) => `${ha.toLocaleString("es-UY")} ha`
