// Lo del blog frente al nicho (quinta auditoría, sección 22): ficha
// técnica, índice, "Actualizado el", buscar y filtrar.
import { describe, expect, it } from "vitest"
import {
  factItems, filterOptions, filterPosts, headingAnchor, tableOfContents, updatedLabel,
  type BlogBlock, type BlogSummary,
} from "./blog"

const card = (slug: string, fields: Partial<BlogSummary> = {}): BlogSummary => ({
  slug, title: `Nota ${slug}`, summary: null, cover_image: null, category: "rutas", region: null, featured: false,
  published_at: "2026-11-01T12:00:00Z", updated_at: null, reading_minutes: 3, points_count: 0, has_map: false, ...fields,
})

describe("ficha técnica", () => {
  it("lo que se sabe, en orden: distancia y desnivel del recorrido, después lo cargado", () => {
    const items = factItems({ distance_km: 12.34, elevation_gain: 700, facts: { difficulty: "moderada", duration: "2 días", route_type: "travesia", season: "Nov a abril" } })
    expect(items.map(i => `${i.label}: ${i.value}`)).toEqual([
      "Distancia: 12,3 km", "Desnivel: 700 m", "Duración: 2 días", "Dificultad: Moderada", "Recorrido: Travesía", "Mejor época: Nov a abril",
    ])
    expect(factItems({ facts: null })).toEqual([])
  })
})

describe("índice", () => {
  const blocks: BlogBlock[] = [
    { type: "heading", level: 2, text: "Día 1: la subida" },
    { type: "text", text: "x" },
    { type: "heading", level: 3, text: "Un detalle" },
    { type: "heading", level: 2, text: "Día 2" },
    { type: "faq", items: [{ q: "¿Agua?", a: "Sí." }] },
  ]
  it("los títulos principales y las preguntas frecuentes, con su ancla", () => {
    expect(tableOfContents(blocks)).toEqual([
      { id: "dia-1-la-subida-0", text: "Día 1: la subida" },
      { id: "dia-2-3", text: "Día 2" },
      { id: "preguntas-frecuentes", text: "Preguntas frecuentes" },
    ])
  })
  it("con menos de tres, no hay índice", () => {
    expect(tableOfContents(blocks.slice(0, 2))).toEqual([])
  })
  it("el ancla no repite aunque dos títulos se llamen igual", () => {
    expect(headingAnchor("Día 1", 0)).not.toBe(headingAnchor("Día 1", 4))
    expect(headingAnchor("¿¡!?", 2)).toBe("seccion-2")
  })
})

describe("Actualizado el", () => {
  it("solo si cambió al menos un día después de publicarse", () => {
    expect(updatedLabel("2026-11-01T12:00:00Z", "2026-11-01T20:00:00Z")).toBeNull()
    expect(updatedLabel("2026-11-01T12:00:00Z", "2026-11-20T12:00:00Z")).toBe("20 de noviembre de 2026")
    expect(updatedLabel("2026-11-01T12:00:00Z", null)).toBeNull()
  })
})

describe("buscar y filtrar en el inicio del blog", () => {
  const posts = [
    card("a", { title: "Cerro Arequita", region: "Lavalleja", facts: { difficulty: "facil" } }),
    card("b", { title: "Refugio Frey", region: "Bariloche, Argentina", summary: "Travesía de dos días", facts: { difficulty: "dificil" } }),
    card("c", { title: "Qué llevar", category: "consejos" }),
  ]
  it("busca sin tildes en el título, el resumen y la zona", () => {
    expect(filterPosts(posts, { q: "arequita" }).map(p => p.slug)).toEqual(["a"])
    expect(filterPosts(posts, { q: "TRAVESIA" }).map(p => p.slug)).toEqual(["b"])
    expect(filterPosts(posts, { q: "lavalleja" }).map(p => p.slug)).toEqual(["a"])
  })
  it("filtra por categoría, zona y dificultad, juntas", () => {
    expect(filterPosts(posts, { category: "rutas", difficulty: "dificil" }).map(p => p.slug)).toEqual(["b"])
    expect(filterPosts(posts, { region: "Lavalleja" }).map(p => p.slug)).toEqual(["a"])
  })
  it("las opciones de los filtros salen de las notas", () => {
    expect(filterOptions(posts)).toEqual({ regions: ["Bariloche, Argentina", "Lavalleja"], difficulties: ["facil", "dificil"] })
  })
})

describe("fechas del backend", () => {
  it("una fecha sin zona es UTC (SQLite en local), no la hora del navegador", async () => {
    const { parseDate } = await import("./blog")
    expect(parseDate("2026-12-09T14:22:00").toISOString()).toBe("2026-12-09T14:22:00.000Z")
    expect(parseDate("2026-12-09T14:22:00+00:00").toISOString()).toBe("2026-12-09T14:22:00.000Z")
    expect(parseDate("2026-12-09T11:22:00-03:00").toISOString()).toBe("2026-12-09T14:22:00.000Z")
  })
})
