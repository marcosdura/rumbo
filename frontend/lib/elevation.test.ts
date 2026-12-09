import { describe, expect, it } from "vitest"
import { distanceKm, elevationProfile, profilePaths } from "./elevation"

describe("perfil de altura", () => {
  it("la distancia entre dos puntos, en km", () => {
    // Un grado de latitud: unos 111 km.
    expect(distanceKm([-34, -55], [-35, -55])).toBeCloseTo(111.2, 0)
  })

  it("acumula la distancia y saltea los puntos sin altura", () => {
    const profile = elevationProfile([[-34, -55, 100], [-34.01, -55, null], [-34.02, -55, 300]])
    expect(profile.map(p => p.ele)).toEqual([100, 300])
    expect(profile[1].km).toBeCloseTo(2.22, 1)
  })

  it("sin al menos dos alturas, no hay perfil", () => {
    expect(elevationProfile([[-34, -55, null], [-34.1, -55, 200]])).toEqual([])
    expect(profilePaths([], 100, 50)).toBeNull()
  })

  it("arma la línea y el área para el SVG, con la altura mínima y máxima", () => {
    const paths = profilePaths([{ km: 0, ele: 1000 }, { km: 5, ele: 1700 }, { km: 10, ele: 1200 }], 200, 100)!
    expect(paths.line.startsWith("M4.0 96.0")).toBe(true)
    expect(paths.area.endsWith("Z")).toBe(true)
    expect([paths.min, paths.max, paths.km]).toEqual([1000, 1700, 10])
  })
})
