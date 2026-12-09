// El perfil de altura de un recorrido (lib/gpx.ts TrackPoint): cuánto se
// sube y se baja a lo largo de la distancia. Solo con los puntos que traen
// altura; sin al menos dos, no hay perfil.
import type { TrackPoint } from "@/lib/gpx"

export type ProfilePoint = { km: number; ele: number }

const R = 6371 // radio de la Tierra, en km

export function distanceKm(a: [number, number], b: [number, number]): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

// La distancia acumulada y la altura de cada punto con altura.
export function elevationProfile(points: TrackPoint[]): ProfilePoint[] {
  const out: ProfilePoint[] = []
  let km = 0
  for (let i = 0; i < points.length; i++) {
    if (i > 0) km += distanceKm([points[i - 1][0], points[i - 1][1]], [points[i][0], points[i][1]])
    const ele = points[i][2]
    if (ele !== null && Number.isFinite(ele)) out.push({ km, ele })
  }
  return out.length >= 2 ? out : []
}

// La línea (y el área debajo) para un SVG de width × height, con margen.
export function profilePaths(profile: ProfilePoint[], width: number, height: number, pad = 4) {
  if (profile.length < 2) return null
  const maxKm = profile[profile.length - 1].km || 1
  const eles = profile.map(p => p.ele)
  const min = Math.min(...eles)
  const max = Math.max(...eles)
  const span = max - min || 1
  const x = (km: number) => pad + (km / maxKm) * (width - 2 * pad)
  const y = (ele: number) => pad + (1 - (ele - min) / span) * (height - 2 * pad)
  const line = profile.map((p, i) => `${i ? "L" : "M"}${x(p.km).toFixed(1)} ${y(p.ele).toFixed(1)}`).join(" ")
  const area = `${line} L${x(maxKm).toFixed(1)} ${height - pad} L${x(0).toFixed(1)} ${height - pad} Z`
  return { line, area, min: Math.round(min), max: Math.round(max), km: maxKm }
}
