import { describe, expect, it } from "vitest"
import { distanceLabel, kindLabel } from "./localities"

const PEDRERA = { name: "La Pedrera", lat: -34.5915, lng: -54.12686 }

describe("Localidades", () => {
  it("la distancia de un lugar a la localidad, para la card", () => {
    expect(distanceLabel({ lat: -34.5915, lng: -54.12686 }, PEDRERA)).toBe("a 100 m de La Pedrera")
    expect(distanceLabel({ lat: -34.5965, lng: -54.12686 }, PEDRERA)).toBe("a 600 m de La Pedrera")
    // Casi 1 km: no "1000 m".
    expect(distanceLabel({ lat: -34.6001, lng: -54.12686 }, PEDRERA)).toBe("a 1 km de La Pedrera")
    expect(distanceLabel({ lat: -34.6315, lng: -54.12686 }, PEDRERA)).toBe("a 4,4 km de La Pedrera")
    expect(distanceLabel({ lat: -34.7915, lng: -54.12686 }, PEDRERA)).toBe("a 22 km de La Pedrera")
    expect(distanceLabel({ lat: null, lng: -54.1 }, PEDRERA)).toBeNull()
  })

  it("qué es cada una", () => {
    expect(kindLabel("village")).toBe("Pueblo")
    expect(kindLabel("hamlet")).toBe("Paraje")
    expect(kindLabel("otra")).toBe("Localidad")
  })
})
