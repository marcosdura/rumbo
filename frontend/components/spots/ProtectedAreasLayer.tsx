"use client"

// La capa «Áreas protegidas» del mapa del buscador: las zonas pintadas, no
// como pins (un parque no es un punto), con un arbolito para encontrarlas de
// lejos: las más chicas no se ven con todo el país en pantalla. Apagada al
// entrar; prendida, SpotsMap oculta los lugares para que no se pisen.
import L from "leaflet"
import { useEffect, useMemo, useState } from "react"
import { Marker, Polygon, Popup, Tooltip, useMap, useMapEvents } from "react-leaflet"
import { api } from "@/lib/api"
import type { BlogSummary } from "@/lib/blog"
import { escapeHtml } from "@/lib/text"
import {
  AREAS_URL, GUIDE_SLUG, URUGUAY_BOUNDS, guideHref, hectaresLabel, spotsNear, type ProtectedArea,
} from "@/lib/protectedAreas"
import "./protected-areas.css"

type MapSpot = { id: number; slug: string; name: string; lat: number; lng: number }

// De cerca el contorno se ve solo: el arbolito sobra.
const OUTLINE_ZOOM = 11
// Los lugares no se ven en el mapa con la capa prendida: se listan acá.
const MAX_NEAR = 5

export function useProtectedAreas() {
  const [on, setOn] = useState(false)
  const [list, setList] = useState<ProtectedArea[] | null>(null)
  const [guide, setGuide] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)

  async function toggle() {
    if (on) return setOn(false)
    setError(false)
    if (!list) {
      setLoading(true)
      try {
        const res = await fetch(AREAS_URL)
        if (!res.ok) throw new Error(String(res.status))
        setList(await res.json())
      } catch {
        setError(true)
        return
      } finally {
        setLoading(false)
      }
      // ¿Está publicada la guía? Sin ella, el globo va sin ese link.
      api.get<BlogSummary[]>("/blog/posts")
        .then(({ data }) => setGuide(data.some(p => p.slug === GUIDE_SLUG)))
        .catch(() => {})
    }
    setOn(true)
  }

  return { on, list: list ?? [], shown: on && !!list, guide, loading, error, toggle }
}

export function ProtectedAreasButton({ state }: { state: ReturnType<typeof useProtectedAreas> }) {
  return (
    <div className="areas-toggle-wrap">
      {state.error && <p role="alert" className="areas-error">No se pudieron cargar. Probá de nuevo.</p>}
      <button
        type="button"
        className={`areas-toggle${state.on ? " is-on" : ""}`}
        aria-pressed={state.on}
        onClick={state.toggle}
        disabled={state.loading}
      >
        🌳 {state.loading ? "Cargando…" : "Áreas protegidas"}
      </button>
    </div>
  )
}

// El nombre va como aria-label y no en `title`: el navegador mostraba además
// su propio cartelito.
const treeIcon = (name: string) => L.divIcon({
  html: `<span role="img" aria-label="${escapeHtml(name)}">🌳</span>`,
  className: "area-tree", iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12],
})

export default function ProtectedAreasLayer({ areas, guide, spots }: { areas: ProtectedArea[]; guide: boolean; spots: MapSpot[] }) {
  const map = useMap()
  const [zoom, setZoom] = useState(() => map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })

  // Al prenderla, el país entero: se ven todas.
  useEffect(() => {
    map.fitBounds(URUGUAY_BOUNDS, { padding: [12, 12] })
  }, [map])

  return (
    <>
      {areas.map(area => (
        <Area key={area.slug} area={area} guide={guide} spots={spots} showTree={!area.rings || zoom < OUTLINE_ZOOM} />
      ))}
    </>
  )
}

function Area({ area, guide, spots, showTree }: { area: ProtectedArea; guide: boolean; spots: MapSpot[]; showTree: boolean }) {
  const icon = useMemo(() => treeIcon(area.name), [area.name])
  const popup = <Popup><AreaPopup area={area} guide={guide} spots={spots} /></Popup>
  return (
    <>
      {area.rings && (
        <Polygon positions={area.rings} pathOptions={{ color: "#2d6a4f", weight: 1.5, fillColor: "#40916c", fillOpacity: 0.22, fillRule: "evenodd" }}>
          <Tooltip sticky direction="top" offset={[0, -10]} opacity={1} className="area-tip">{area.name}</Tooltip>
          {popup}
        </Polygon>
      )}
      {showTree && (
        <Marker position={[area.lat, area.lng]} icon={icon} zIndexOffset={500} riseOnHover>
          <Tooltip direction="top" offset={[0, -16]} opacity={1} className="area-tip">{area.name}</Tooltip>
          {popup}
        </Marker>
      )}
    </>
  )
}

export function AreaPopup({ area, guide, spots }: { area: ProtectedArea; guide: boolean; spots: MapSpot[] }) {
  const map = useMap()
  const near = useMemo(() => spotsNear(area, spots), [area, spots])

  function zoomIn() {
    map.closePopup()
    if (area.rings) map.fitBounds(L.latLngBounds(area.rings.flat()), { padding: [40, 40], maxZoom: 15 })
    else map.setView([area.lat, area.lng], 11)
  }

  return (
    <div className="area-popup">
      <p className="area-popup-kind">🌳 {area.category}</p>
      <p className="area-popup-name">{area.name}</p>
      <p className="area-popup-meta">{[area.department, area.hectares ? hectaresLabel(area.hectares) : null].filter(Boolean).join(" · ")}</p>
      <p className="area-popup-text">{area.summary}</p>
      {near.length > 0 && (
        <div className="area-popup-near">
          <p>En el área o cerca</p>
          <ul>
            {near.slice(0, MAX_NEAR).map(s => <li key={s.id}><a href={`/spots/${s.slug}`}>{s.name}</a></li>)}
          </ul>
          {near.length > MAX_NEAR && <small>y {near.length - MAX_NEAR} más</small>}
        </div>
      )}
      <div className="area-popup-actions">
        <button type="button" onClick={zoomIn}>Acercar</button>
        {guide && <a href={guideHref(area)}>Cómo visitarla →</a>}
      </div>
      <small className="area-popup-note">{area.rings ? "Límites orientativos" : "Ubicación aproximada"}</small>
    </div>
  )
}
