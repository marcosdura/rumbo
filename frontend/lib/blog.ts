// El blog (backend/blog.py): tipos, el texto con formato de las notas y los
// puntos del mapa listos para mostrar (numerados, con nombre y emoji, sean
// lugares de Rumbo o puntos libres).
import { fold, stripAccents } from "@/lib/text"
import type { SpotCardData } from "@/components/spots/SpotCard"
import { categoryEmoji } from "@/lib/categories"
import type { TrackPoint } from "@/lib/gpx"

export type BlogCategory = "rutas" | "refugios" | "consejos" | "equipo"

export const BLOG_CATEGORIES: { slug: BlogCategory; label: string; emoji: string; description: string }[] = [
  { slug: "rutas", label: "Rutas", emoji: "🥾", description: "Senderos y caminatas, con mapa y recorrido." },
  { slug: "refugios", label: "Refugios", emoji: "🛖", description: "Travesías de varios días durmiendo en la montaña." },
  { slug: "consejos", label: "Consejos", emoji: "💡", description: "Para salir preparado y volver con ganas." },
  { slug: "equipo", label: "Equipo", emoji: "🎒", description: "Qué llevar, qué comprar y cómo cuidarlo." },
]

export const categoryLabel = (slug: string) => BLOG_CATEGORIES.find(c => c.slug === slug)?.label ?? slug

// "?categoria=rutas" del link, o null si no es una categoría.
export const asCategory = (raw: unknown): BlogCategory | null =>
  BLOG_CATEGORIES.some(c => c.slug === raw) ? (raw as BlogCategory) : null

export type PointType = "refugio" | "camping" | "mirador" | "agua" | "cima" | "estacionamiento" | "pueblo" | "otro"

export const POINT_TYPES: Record<PointType, { label: string; emoji: string }> = {
  refugio: { label: "Refugio", emoji: "🛖" },
  camping: { label: "Camping", emoji: "🏕️" },
  mirador: { label: "Mirador", emoji: "🔭" },
  agua: { label: "Agua", emoji: "💧" },
  cima: { label: "Cima", emoji: "⛰️" },
  estacionamiento: { label: "Estacionamiento", emoji: "🅿️" },
  pueblo: { label: "Pueblo", emoji: "🏘️" },
  otro: { label: "Punto", emoji: "📍" },
}

export type SpotPoint = { id: string; spot_id: number; note: string | null }
export type FreePoint = {
  id: string; name: string; type: PointType; lat: number; lng: number
  note: string | null; image: string | null; url: string | null
}
export type MapPoint = SpotPoint | FreePoint

export type BlogTrack = {
  id: string; name: string; points: TrackPoint[]
  distance_km: number; elevation_gain: number | null; elevation_loss: number | null
}

export type BlogMapData = { points: MapPoint[]; tracks: BlogTrack[] }

export type BlogBlock =
  | { type: "heading"; level: 2 | 3; text: string }
  | { type: "text"; text: string }
  | { type: "image"; image: string; caption: string | null; alt: string | null }
  | { type: "gallery"; images: { image: string; caption: string | null }[] }
  | { type: "point"; point: string; text: string | null }
  | { type: "spot"; spot_id: number }
  | { type: "tip"; tone: "tip" | "warning"; title: string | null; text: string }
  | { type: "checklist"; title: string | null; items: string[] }
  | { type: "video"; platform: "youtube" | "instagram"; video_id: string; url: string; title: string; cover: string | null }
  | { type: "gpx"; track: string }
  | ({ type: "info" } & Partial<Record<InfoField, string | null>>)
  | { type: "faq"; items: { q: string; a: string }[] }

// La información práctica (bloque "info", backend/blog.py INFO_FIELDS).
export type InfoField = "how_to_get" | "parking" | "permits" | "costs" | "water" | "signal" | "safety"
export const INFO_FIELDS: { field: InfoField; label: string; emoji: string }[] = [
  { field: "how_to_get", label: "Cómo llegar", emoji: "🚌" },
  { field: "parking", label: "Estacionamiento", emoji: "🅿️" },
  { field: "permits", label: "Permisos y registro", emoji: "📝" },
  { field: "costs", label: "Costos", emoji: "💲" },
  { field: "water", label: "Agua", emoji: "💧" },
  { field: "signal", label: "Señal", emoji: "📶" },
  { field: "safety", label: "Seguridad", emoji: "⚠️" },
]

// La ficha técnica de la nota (backend/blog.py clean_facts).
export type Difficulty = "facil" | "moderada" | "dificil" | "experta"
export type RouteType = "ida-y-vuelta" | "circular" | "travesia" | "solo-ida"
export type BlogFacts = {
  difficulty?: Difficulty | null
  duration?: string | null
  route_type?: RouteType | null
  season?: string | null
}
export const DIFFICULTIES: Record<Difficulty, string> = {
  facil: "Fácil", moderada: "Moderada", dificil: "Difícil", experta: "Experta",
}
export const ROUTE_TYPES: Record<RouteType, string> = {
  "ida-y-vuelta": "Ida y vuelta", circular: "Circular", travesia: "Travesía", "solo-ida": "Solo ida",
}

export type BlogSpot = SpotCardData & { lat?: number | null; lng?: number | null }

export type BlogSummary = {
  slug: string
  title: string
  summary: string | null
  cover_image: string | null
  category: BlogCategory
  region: string | null
  featured: boolean
  published_at: string
  updated_at: string | null
  reading_minutes: number
  points_count: number
  has_map: boolean
  facts?: BlogFacts | null
  author?: string | null
  // El primer recorrido: para las tarjetas y los filtros.
  distance_km?: number | null
  elevation_gain?: number | null
}

export type BlogPostData = BlogSummary & {
  map: BlogMapData | null
  blocks: BlogBlock[]
  spots: Record<string, BlogSpot>
  related: BlogSummary[]
}

// ─── Puntos del mapa ────────────────────────────────────────────────────────

export type ResolvedPoint = {
  id: string
  number: number
  name: string
  emoji: string
  kind: string
  lat: number | null
  lng: number | null
  note: string | null
  // Punto libre: su foto (cloudinary_public_id) y un link de afuera.
  image: string | null
  url: string | null
  // Lugar de Rumbo: su página y su departamento.
  spot: BlogSpot | null
  href: string | null
}

export const isSpotPoint = (p: MapPoint): p is SpotPoint => "spot_id" in p && p.spot_id != null

export function resolvePoints(map: BlogMapData | null, spots: Record<string, BlogSpot>): ResolvedPoint[] {
  if (!map) return []
  const out: ResolvedPoint[] = []
  for (const p of map.points) {
    const number = out.length + 1
    if (isSpotPoint(p)) {
      const spot = spots[String(p.spot_id)]
      // El backend ya saca los que no están publicados; por las dudas.
      if (!spot) continue
      const category = spot.categories?.[0]?.name ?? (spot.category as { name?: string } | null | undefined)?.name ?? null
      out.push({
        id: p.id, number, name: spot.name, emoji: categoryEmoji(category), kind: category ?? "Lugar",
        lat: spot.lat ?? null, lng: spot.lng ?? null, note: p.note,
        image: null, url: null, spot, href: `/spots/${spot.slug}`,
      })
    } else {
      const info = POINT_TYPES[p.type] ?? POINT_TYPES.otro
      out.push({
        id: p.id, number, name: p.name, emoji: info.emoji, kind: info.label,
        lat: p.lat, lng: p.lng, note: p.note, image: p.image, url: p.url, spot: null, href: null,
      })
    }
  }
  return out
}

// ─── Texto con formato ──────────────────────────────────────────────────────
// Lo poco que hace falta para escribir una nota, en Markdown simple:
// párrafos (línea en blanco), listas ("- "), **negrita**, *cursiva* y
// [links](https://...). Se arma como elementos de React: nunca HTML crudo.

export type Inline =
  | { t: "text"; v: string }
  | { t: "b"; v: string }
  | { t: "i"; v: string }
  | { t: "link"; v: string; href: string }
  | { t: "br" }

export type RichBlock = { kind: "p"; inline: Inline[] } | { kind: "ul"; items: Inline[][] }

const INLINE = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(([^)\s]+)\)/g

// Solo links de afuera por http(s) o páginas de Rumbo ("/lugares/camping"):
// nada de javascript: ni data:.
export function safeHref(href: string): string | null {
  // Un link interno: "/algo", pero no "//sitio" ni "/\sitio" (el navegador
  // toma los dos como un link a otro sitio).
  if (/^\/(?![/\\])/.test(href)) return href.includes("\\") ? null : href
  try {
    const url = new URL(href)
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null
  } catch {
    return null
  }
}

export function isExternal(href: string): boolean {
  return /^https?:\/\//.test(href)
}

export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  const lines = text.split("\n")
  lines.forEach((line, n) => {
    if (n > 0) out.push({ t: "br" })
    let last = 0
    for (const m of line.matchAll(INLINE)) {
      if (m.index! > last) out.push({ t: "text", v: line.slice(last, m.index) })
      if (m[1] != null) out.push({ t: "b", v: m[1] })
      else if (m[2] != null) out.push({ t: "i", v: m[2] })
      else {
        const href = safeHref(m[4])
        out.push(href ? { t: "link", v: m[3], href } : { t: "text", v: m[3] })
      }
      last = m.index! + m[0].length
    }
    if (last < line.length) out.push({ t: "text", v: line.slice(last) })
  })
  return out
}

export function parseRichText(text: string): RichBlock[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map(chunk => chunk.trim())
    .filter(Boolean)
    .map((chunk): RichBlock => {
      const lines = chunk.split("\n")
      if (lines.every(l => /^\s*[-*•]\s+/.test(l))) {
        return { kind: "ul", items: lines.map(l => parseInline(l.replace(/^\s*[-*•]\s+/, ""))) }
      }
      return { kind: "p", inline: parseInline(chunk) }
    })
}

// ─── Lo demás ───────────────────────────────────────────────────────────────

export const youtubeThumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`

// Una fecha del backend. Sin zona (así las da SQLite en local) es UTC: el
// navegador la tomaba como hora local y una nota de hoy parecía programada.
export const parseDate = (iso: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`)

export function publishedLabel(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = parseDate(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString("es-UY", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Montevideo" })
}

export const readingLabel = (minutes: number) => `${minutes} min de lectura`

// "Actualizado el …" solo si cambió al menos un día después de publicarse
// (una corrección del mismo día no cuenta).
export function updatedLabel(published: string | null | undefined, updated: string | null | undefined): string | null {
  if (!published || !updated) return null
  const p = parseDate(published).getTime()
  const u = parseDate(updated).getTime()
  if (Number.isNaN(p) || Number.isNaN(u) || u - p < 24 * 3600_000) return null
  return publishedLabel(updated)
}

// La ficha técnica como pills: lo que se sabe, en orden de importancia.
export function factItems(post: Pick<BlogSummary, "facts" | "distance_km" | "elevation_gain">): { icon: string; label: string; value: string }[] {
  const f = post.facts ?? {}
  const items: { icon: string; label: string; value: string }[] = []
  if (post.distance_km) items.push({ icon: "📏", label: "Distancia", value: `${post.distance_km.toLocaleString("es-UY", { maximumFractionDigits: 1 })} km` })
  if (post.elevation_gain) items.push({ icon: "⛰️", label: "Desnivel", value: `${post.elevation_gain} m` })
  if (f.duration) items.push({ icon: "⏱️", label: "Duración", value: f.duration })
  if (f.difficulty) items.push({ icon: "🧭", label: "Dificultad", value: DIFFICULTIES[f.difficulty] })
  if (f.route_type) items.push({ icon: "🔁", label: "Recorrido", value: ROUTE_TYPES[f.route_type] })
  if (f.season) items.push({ icon: "📅", label: "Mejor época", value: f.season })
  return items
}

export function trackStats(track: Pick<BlogTrack, "distance_km" | "elevation_gain" | "elevation_loss">): string[] {
  const km = `${track.distance_km.toLocaleString("es-UY", { maximumFractionDigits: 1 })} km`
  return [
    km,
    track.elevation_gain != null ? `↗ ${track.elevation_gain} m` : null,
    track.elevation_loss != null ? `↘ ${track.elevation_loss} m` : null,
  ].filter((s): s is string => s != null)
}

// La nota destacada va arriba del inicio del blog: la marcada, o si no la última.
export function splitFeatured(posts: BlogSummary[]): { featured: BlogSummary | null; rest: BlogSummary[] } {
  const featured = posts.find(p => p.featured) ?? posts[0] ?? null
  return { featured, rest: posts.filter(p => p !== featured) }
}

// Ancla de un título de la nota: el índice lleva hasta ahí. Con el número de
// bloque, por si dos títulos se llaman igual.
export const headingAnchor = (text: string, index: number) =>
  `${stripAccents(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "seccion"}-${index}`

// Los títulos principales (nivel 2) para el índice: solo si son tres o más.
export function tableOfContents(blocks: BlogBlock[]): { id: string; text: string }[] {
  const items = blocks.flatMap((b, i) => (b.type === "heading" && b.level === 2 ? [{ id: headingAnchor(b.text, i), text: b.text }] : []))
  if (blocks.some(b => b.type === "faq")) items.push({ id: "preguntas-frecuentes", text: "Preguntas frecuentes" })
  return items.length >= 3 ? items : []
}

// Ancla de un punto en el texto: el mapa lleva hasta ahí.
export const pointAnchor = (id: string) => `punto-${id}`

// ─── El inicio del blog: buscar y filtrar ───────────────────────────────────

export type BlogFilters = {
  category?: BlogCategory | null
  q?: string
  region?: string | null
  difficulty?: Difficulty | null
}

// Las notas que coinciden con lo elegido. Buscar mira el título, el resumen
// y la zona, sin tildes ni mayúsculas.
export function filterPosts(posts: BlogSummary[], f: BlogFilters): BlogSummary[] {
  const q = fold(f.q ?? "")
  return posts.filter(p =>
    (!f.category || p.category === f.category)
    && (!f.region || p.region === f.region)
    && (!f.difficulty || p.facts?.difficulty === f.difficulty)
    && (!q || fold(`${p.title} ${p.summary ?? ""} ${p.region ?? ""}`).includes(q)))
}

// Las zonas y dificultades que tienen notas (para los filtros).
export function filterOptions(posts: BlogSummary[]) {
  const regions = [...new Set(posts.map(p => p.region).filter((r): r is string => !!r))].sort((a, b) => a.localeCompare(b, "es"))
  const difficulties = (Object.keys(DIFFICULTIES) as Difficulty[]).filter(d => posts.some(p => p.facts?.difficulty === d))
  return { regions, difficulties }
}

// Las zonas con notas y cuántas tiene cada una (la más usada primero).
export function regionCounts(posts: BlogSummary[]): { region: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const p of posts) if (p.region) counts.set(p.region, (counts.get(p.region) ?? 0) + 1)
  return [...counts].map(([region, count]) => ({ region, count }))
    .sort((a, b) => b.count - a.count || a.region.localeCompare(b.region, "es"))
}

