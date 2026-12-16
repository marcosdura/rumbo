// Los datos de un lugar, para "Falta un dato" y "Un dato está mal"
// (components/spot-detail/SpotReportModal): agrupados en General y cada tipo
// que tiene el lugar. Falta lo que la página no muestra; puede estar mal lo
// que sí muestra.
import { AMENITY_CATEGORIES, AMENITY_ICONS, GLAMPING_AMENITY_CATEGORIES, GLAMPING_AMENITY_MAP, TREKKING_FEATURES } from "@/components/agregar-lugar/constants"
import { knownPractical, PRACTICAL_FIELDS } from "./practicalInfo"
import { kayakRows, surfRows } from "./serviceDetail"
import { priceLabel } from "./spotCard"
import { seasonLabel, type DetailSpot } from "./spotDetail"
import type { TrekkingDetail } from "./types"

export type InfoReason = "missing_info" | "wrong_info"

// Un dato marcado, como se manda y se guarda (backend schemas.ReportItem).
export type ReportItem = { key: string; group: string; label: string; current?: string | null; value?: string | null }

export type ReportField = {
  key: string
  label: string
  emoji?: string
  // service: está o no está (duchas). choice: sí o no, y cuál importa
  // (mascotas). value: un valor (precio).
  kind: "service" | "choice" | "value"
  // Si la página lo muestra, y qué dice (los servicios que están: null).
  present: boolean
  current: string | null
  options?: [string, string]
  // Subtítulo dentro del tipo ("Cocina & comida").
  section?: string
}

export type ReportGroup = { id: string; label: string; emoji: string; fields: ReportField[] }

type Unit = { accommodation_type?: string | null; capacity?: number | null; price_per_night?: number | null; min_nights?: number | null }
type Motorhome = {
  capacity?: number | null; surface_type?: string | null; max_stay_nights?: number | null
  has_water?: boolean | null; has_electricity?: boolean | null; has_dump_station?: boolean | null
}

export type ReportSpot = Omit<DetailSpot, "glamping_detail"> & {
  description?: string | null
  lat?: number | null
  lng?: number | null
  email?: unknown
  whatsapp?: unknown
  instagram?: unknown
  is_public?: boolean | null
  reservation_required?: boolean | null
  cell_signal?: boolean | null
  amenities?: { name: string }[]
  glamping_detail?: Unit[] | null
  glamping_amenities?: object | null
  motorhome_detail?: unknown
  trekking_detail?: TrekkingDetail | null
}

const service = (key: string, label: string, present: boolean, emoji?: string, section?: string): ReportField =>
  ({ key, label, emoji, kind: "service", present, current: null, section })
const value = (key: string, label: string, emoji: string | undefined, current: string | null | undefined): ReportField =>
  ({ key, label, emoji, kind: "value", present: !!current, current: current || null })
const choice = (key: string, label: string, emoji: string, options: [string, string], current: string | null): ReportField =>
  ({ key, label, emoji, kind: "choice", options, present: !!current, current })
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null)

// "Acepta mascotas" es un servicio viejo del camping: se muestra (y se
// avisa) en la información práctica.
const OLD_AMENITIES = ["Acepta mascotas"]
const SURFACES: Record<string, string> = { cesped: "Césped", ripio: "Ripio", asfalto: "Asfalto", tierra: "Tierra" }
const PRACTICAL_LABELS = { pets_allowed: "Mascotas", reservation_required: "Reserva", cell_signal: "Señal de celular" }
// Figura, pero no se repite acá: ya está a la vista en la página.
const SEEN = "ver la página"
const TRANSPORT: [string, string] = ["Se llega en transporte público", "No se llega en transporte público"]
const ACCESS: [string, string] = ["Acceso público", "Acceso privado"]

function generalFields(spot: ReportSpot): ReportField[] {
  const known = new Map(knownPractical(spot).map(k => [k.key, k.text]))
  const transport = spot.public_transport === "si" ? TRANSPORT[0] : spot.public_transport === "no" ? TRANSPORT[1] : null
  // El precio es del lugar en camping, motorhome, escuelas y servicios; en
  // glamping es de cada alojamiento (va en su grupo).
  const priced = ["Camping", "Motorhome"].includes(spot.category?.name ?? "") || spot.surf_detail || spot.kayak_service_detail
  return [
    ...(priced ? [value("price", "Precio", "💲", priceLabel({ ...spot, categories: null }))] : []),
    value("season", "Temporada", "🗓️", seasonLabel(spot.season_start, spot.season_end)),
    value("whatsapp", "WhatsApp", "💬", text(spot.whatsapp)),
    value("email", "Email", "✉️", text(spot.email)),
    value("instagram", "Instagram", "📷", text(spot.instagram)),
    ...PRACTICAL_FIELDS.map(f => choice(f.key, PRACTICAL_LABELS[f.key], f.emoji, [f.yes, f.no], known.get(f.key) ?? null)),
    choice("public_transport", "Transporte público", "🚌", TRANSPORT, transport),
    choice("is_public", "Acceso", "🚪", ACCESS, spot.is_public == null ? null : ACCESS[spot.is_public ? 0 : 1]),
    value("location", "Ubicación en el mapa", "📍", spot.lat != null && spot.lng != null ? SEEN : null),
    value("description", "Descripción", "📝", text(spot.description) ? SEEN : null),
  ]
}

function campingFields(spot: ReportSpot): ReportField[] {
  const has = new Set((spot.amenities ?? []).map(a => a.name))
  const listed = AMENITY_CATEGORIES.flatMap(c => c.names.map(n => service(`amenity:${n}`, n, has.has(n), AMENITY_ICONS[n], c.label)))
  const known = new Set([...AMENITY_CATEGORIES, ...GLAMPING_AMENITY_CATEGORIES].flatMap(c => c.names))
  const others = [...has].filter(n => !known.has(n) && !OLD_AMENITIES.includes(n)).map(n => service(`amenity:${n}`, n, true, AMENITY_ICONS[n], "Otros"))
  return [...listed, ...others]
}

function glampingFields(spot: ReportSpot): ReportField[] {
  const units = spot.glamping_detail ?? []
  // Con varios alojamientos, lo de todos: "2 personas / 4 personas".
  const all = (pick: (u: Unit) => string | null) => [...new Set(units.map(pick).filter(Boolean))].join(" / ") || null
  const flags = (spot.glamping_amenities ?? {}) as Record<string, unknown>
  const names = new Set((spot.amenities ?? []).map(a => a.name))
  return [
    value("glamping.accommodation_type", "Tipo de alojamiento", "🛖", all(u => text(u.accommodation_type))),
    value("glamping.capacity", "Capacidad", "👥", all(u => u.capacity ? `${u.capacity} persona${u.capacity !== 1 ? "s" : ""}` : null)),
    value("glamping.price_per_night", "Precio por noche", "💲", all(u => u.price_per_night ? `$${Math.round(u.price_per_night).toLocaleString("es-UY")}` : null)),
    value("glamping.min_nights", "Mínimo de noches", "🌙", all(u => u.min_nights == null ? null : u.min_nights > 0 ? `${u.min_nights}` : "Sin mínimo")),
    ...GLAMPING_AMENITY_CATEGORIES.flatMap(c => c.names.map(n => {
      const column = GLAMPING_AMENITY_MAP[n]
      return service(column ? `glamping.${column}` : `amenity:${n}`, n, column ? flags[column] === true : names.has(n), AMENITY_ICONS[n], c.label)
    })),
  ]
}

function motorhomeFields(spot: ReportSpot): ReportField[] {
  const d = (spot.motorhome_detail ?? {}) as Motorhome
  return [
    service("motorhome.has_water", "Agua", !!d.has_water, "💧"),
    service("motorhome.has_electricity", "Electricidad", !!d.has_electricity, "⚡"),
    service("motorhome.has_dump_station", "Descarga de aguas (dump station)", !!d.has_dump_station, "🚽"),
    value("motorhome.capacity", "Capacidad", "🚐", d.capacity ? `${d.capacity} motorhome(s)` : null),
    value("motorhome.surface_type", "Superficie", "🪨", d.surface_type ? SURFACES[d.surface_type] ?? d.surface_type : null),
    value("motorhome.max_stay_nights", "Estadía máxima", "🌙", d.max_stay_nights ? `${d.max_stay_nights} noches` : null),
  ]
}

// Lo de trekking también se muestra cuando no hay ("Sin baños").
function trekkingFields(spot: ReportSpot): ReportField[] {
  return TREKKING_FEATURES.map(f => {
    const v = spot.trekking_detail?.[f.key]
    return { ...service(`trekking.${f.key}`, f.label, v != null, f.emoji), current: v === false ? "No" : null }
  })
}

// De una escuela o servicio: las mismas filas que muestra su página.
const serviceFields = (prefix: string, labels: string[], rows: { label: string; value: string }[]) =>
  labels.map(l => value(`${prefix}.${l}`, l, undefined, rows.find(r => r.label.endsWith(l))?.value))

const SURF_LABELS = ["Dónde opera", "Tipo de clase", "Duración", "Equipo", "Niveles", "Idiomas"]
const KAYAK_LABELS = ["Dónde opera", "Tipo de agua", "Dificultad", "Duración", "Tipo de kayak", "Alquiler", "Guía", "Chaleco salvavidas"]

export function reportGroups(spot: ReportSpot): ReportGroup[] {
  const names = new Set([...(spot.categories ?? []), ...(spot.category ? [spot.category] : [])].map(c => c.name))
  const groups: ReportGroup[] = []
  if (names.has("Camping")) groups.push({ id: "camping", label: "Camping", emoji: "⛺", fields: campingFields(spot) })
  if (names.has("Glamping")) groups.push({ id: "glamping", label: "Glamping", emoji: "🛖", fields: glampingFields(spot) })
  if (names.has("Motorhome")) groups.push({ id: "motorhome", label: "Motorhome", emoji: "🚐", fields: motorhomeFields(spot) })
  if (names.has("Trekking")) groups.push({ id: "trekking", label: "Trekking", emoji: "🥾", fields: trekkingFields(spot) })
  // Una playa o laguna (Surf / Kayak sin estos datos) solo tiene lo general.
  if (spot.surf_detail) groups.push({ id: "surf", label: "Surf", emoji: "🏄", fields: serviceFields("surf", SURF_LABELS, surfRows(spot.surf_detail)) })
  if (spot.kayak_service_detail) groups.push({ id: "kayak", label: "Kayak", emoji: "🛶", fields: serviceFields("kayak", KAYAK_LABELS, kayakRows(spot.kayak_service_detail)) })
  // El tipo principal primero; General, al final.
  groups.sort((a, b) => Number(b.label === spot.category?.name) - Number(a.label === spot.category?.name))
  return [...groups, { id: "general", label: "General", emoji: "ℹ️", fields: generalFields(spot) }]
}

// Los grupos con lo que corresponde al motivo; los que quedan vacíos, no van.
export function groupsFor(reason: InfoReason, spot: ReportSpot): ReportGroup[] {
  return reportGroups(spot)
    .map(g => ({ ...g, fields: g.fields.filter(f => f.present === (reason === "wrong_info")) }))
    .filter(g => g.fields.length > 0)
}

// Lo que dice el botón de un dato que figura: "Precio: $500", "No acepta
// mascotas", "Descripción".
export function shownLabel(f: ReportField): string {
  if (!f.current || f.current === SEEN) return f.label
  return f.kind === "choice" ? f.current : `${f.label}: ${f.current}`
}

// Un dato marcado, en palabras (igual que item_text de backend/reports.py).
export function itemText(reason: string, item: ReportItem): string {
  if (reason === "missing_info") return item.value ? `${item.label}: ${item.value}` : item.label
  if (!item.current) return `${item.label} (no hay)`
  if (item.current === SEEN) return `${item.label}: está mal${item.value ? `, sería «${item.value}»` : ""}`
  return `${item.label}: figura «${item.current}»${item.value ? `, sería «${item.value}»` : ""}`
}
