import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { URUGUAY_BOUNDS, distanceToArea, spotsNear, type ProtectedArea } from "./protectedAreas"

const areas: ProtectedArea[] = JSON.parse(readFileSync("public/areas-protegidas.json", "utf-8"))
const find = (slug: string) => areas.find(a => a.slug === slug)!
const square: ProtectedArea = {
  slug: "x", name: "X", category: "Parque nacional", department: "Rocha", hectares: 1, summary: "x", lat: -34, lng: -54,
  rings: [[[-34.1, -54.1], [-34.1, -53.9], [-33.9, -53.9], [-33.9, -54.1], [-34.1, -54.1]]],
}

describe("los datos de las áreas protegidas", () => {
  it("las 22 del SNAP, 8 de ellas parques nacionales, y Santa Teresa aparte", () => {
    expect(areas).toHaveLength(23)
    expect(areas.filter(a => a.category === "Parque nacional")).toHaveLength(8)
    expect(find("santa-teresa").category).toContain("fuera del SNAP")
    expect(new Set(areas.map(a => a.slug)).size).toBe(23)
  })

  it("todas entran en el encuadre del país y dicen algo", () => {
    const [[south, west], [north, east]] = URUGUAY_BOUNDS
    for (const a of areas) {
      for (const [lat, lng] of [[a.lat, a.lng], ...(a.rings ?? []).flat()]) {
        expect(lat > south && lat < north && lng > west && lng < east, a.name).toBe(true)
      }
      expect(a.summary.length, a.name).toBeGreaterThan(20)
    }
  })
})

describe("lugares en el área o cerca", () => {
  it("adentro es 0; afuera, lo que falta hasta el borde", () => {
    expect(distanceToArea(square, [-34, -54])).toBe(0)
    expect(distanceToArea(square, [-34.2, -54.1])).toBeCloseTo(11.1, 0)
  })

  it("un agujero queda afuera", () => {
    const hole: [number, number][] = [[-34.05, -54.05], [-34.05, -53.95], [-33.95, -53.95], [-33.95, -54.05], [-34.05, -54.05]]
    expect(distanceToArea({ ...square, rings: [...square.rings!, hole] }, [-34, -54])).toBeGreaterThan(0)
  })

  it("primero los de adentro, sin los que quedan lejos; sin contorno, desde el punto", () => {
    const spots = [{ id: 1, lat: -34.2, lng: -54 }, { id: 2, lat: -34, lng: -54 }, { id: 3, lat: -31, lng: -56 }]
    expect(spotsNear({ ...square, rings: [[...square.rings![0], [-34.1, -54]]] }, spots).map(s => s.id)).toEqual([2, 1])
    expect(spotsNear({ ...square, rings: undefined }, spots).map(s => s.id)).toEqual([2])
  })
})
