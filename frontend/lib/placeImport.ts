// Importar lugares desde una planilla (panel de admin, "Importar lugares").
// Acá solo se leen las filas y se pasan a los nombres de campo del backend;
// validar (categoría, departamento, coordenadas, sí/no) lo hace
// backend/place_import.py, que devuelve el estado de cada fila.

export type PlaceField =
  | "name" | "category" | "department" | "description" | "lat" | "lng" | "activities" | "price"
  | "email" | "instagram" | "whatsapp" | "pets_allowed" | "reservation_required" | "cell_signal"
  | "access" | "season_start" | "season_end" | "source"

export type PlaceRow = { line: number; raw: Partial<Record<PlaceField, string | number>> }

export type PlaceStatus = "nuevo" | "existe" | "error"
export type PlaceResult = {
  row: number; name: string; status: PlaceStatus; errors: string[]
  category: string | null; department: string | null
}
export type PlaceImportResponse = {
  counts: Record<PlaceStatus, number>
  created: number
  rows: PlaceResult[]
}

// Los encabezados de la planilla de ejemplo (public/lugares-ejemplo.xlsx).
export const PLACE_TEMPLATE_HEADERS = [
  "Nombre", "Categoría", "Departamento", "Descripción", "Latitud", "Longitud", "Otras actividades",
  "Precio", "Email", "Instagram", "WhatsApp", "Mascotas", "Reserva", "Señal", "Acceso",
  "Temporada desde", "Temporada hasta", "Fuente",
] as const
export const MAX_PLACE_ROWS = 500

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()

// Cómo puede venir escrito cada encabezado.
const HEADERS: Record<PlaceField, string[]> = {
  name: ["nombre", "lugar", "nombre del lugar"],
  category: ["categoria", "actividad", "actividad principal", "tipo"],
  department: ["departamento", "depto"],
  description: ["descripcion", "notas"],
  lat: ["latitud", "lat"],
  lng: ["longitud", "lng", "lon"],
  activities: ["otras actividades", "actividades", "otras categorias"],
  price: ["precio", "precio por noche"],
  email: ["email", "mail", "correo"],
  instagram: ["instagram"],
  whatsapp: ["whatsapp", "telefono", "celular"],
  pets_allowed: ["mascotas", "acepta mascotas"],
  reservation_required: ["reserva", "requiere reserva", "con reserva"],
  cell_signal: ["senal", "senal de celular", "senal celular"],
  access: ["acceso", "acceso publico"],
  season_start: ["temporada desde", "desde (mes)", "mes desde"],
  season_end: ["temporada hasta", "hasta (mes)", "mes hasta"],
  source: ["fuente", "link", "url"],
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v)).trim()

// Las filas de la planilla (la primera con datos es la de encabezados).
export function placeRowsFromMatrix(matrix: unknown[][]): { rows: PlaceRow[]; error?: string } {
  const filled = matrix.map((cells, i) => ({ cells, line: i + 1 })).filter(r => r.cells.some(c => text(c)))
  if (filled.length === 0) return { rows: [], error: "La planilla está vacía." }
  const [head, ...body] = filled
  const columns = new Map<PlaceField, number>()
  head.cells.forEach((cell, i) => {
    const h = fold(text(cell))
    const field = (Object.keys(HEADERS) as PlaceField[]).find(f => HEADERS[f].includes(h))
    if (field && !columns.has(field)) columns.set(field, i)
  })
  const missing = (["name", "category", "department"] as PlaceField[]).filter(f => !columns.has(f))
  if (missing.length) {
    return { rows: [], error: `Faltan columnas obligatorias: Nombre, Categoría y Departamento. Los encabezados pueden ser: ${PLACE_TEMPLATE_HEADERS.join(", ")}.` }
  }
  if (body.length === 0) return { rows: [], error: "La planilla no tiene lugares (solo encabezados)." }
  if (body.length > MAX_PLACE_ROWS) return { rows: [], error: `Son ${body.length} lugares: el máximo por vez es ${MAX_PLACE_ROWS}.` }

  const rows = body.map(({ cells, line }) => {
    const raw: PlaceRow["raw"] = {}
    for (const [field, i] of columns) {
      const v = cells[i]
      if (v === null || v === undefined || text(v) === "") continue
      raw[field] = typeof v === "number" ? v : text(v)
    }
    return { line, raw }
  })
  return { rows }
}
