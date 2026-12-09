// El perfil de altura de un recorrido (lib/elevation.ts): el gráfico que
// tienen todas las guías de trekking. En las notas del blog y en la página
// de una ruta. Sin alturas en el GPX, no se muestra.
import { elevationProfile, profilePaths } from "@/lib/elevation"
import type { TrackPoint } from "@/lib/gpx"
import "./ElevationProfile.css"

const W = 600
const H = 140

export default function ElevationProfile({ points, color = "#2d6a4f" }: { points: TrackPoint[]; color?: string }) {
  const paths = profilePaths(elevationProfile(points), W, H)
  if (!paths) return null
  const km = paths.km.toLocaleString("es-UY", { maximumFractionDigits: 1 })
  return (
    <figure className="blog-profile" aria-label={`Perfil de altura: de ${paths.min} a ${paths.max} metros en ${km} km`}>
      <div className="blog-profile-chart">
        <span className="blog-profile-max">{paths.max} m</span>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-hidden="true">
          <path d={paths.area} fill={color} fillOpacity={0.15} />
          <path d={paths.line} fill="none" stroke={color} strokeWidth={2.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        <span className="blog-profile-min">{paths.min} m</span>
      </div>
      <figcaption className="blog-profile-axis"><span>0 km</span><span>{km} km</span></figcaption>
    </figure>
  )
}
