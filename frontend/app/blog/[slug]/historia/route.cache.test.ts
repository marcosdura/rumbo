// @vitest-environment node
import { describe, expect, it, vi } from "vitest"

// Una nota publicada, sin tapa ni mapa: alcanza para armar la imagen.
vi.mock("@/lib/api", async () => {
  const real = await vi.importActual<typeof import("@/lib/api")>("@/lib/api")
  return {
    ...real,
    api: {
      get: async () => ({
        data: {
          slug: "consejos", title: "Qué llevar", summary: "Lo básico para acampar.", cover_image: null, category: "consejos",
          region: null, featured: false, published_at: "2026-11-01T12:00:00Z", updated_at: null, reading_minutes: 3,
          points_count: 0, has_map: false, map: null, blocks: [], spots: {}, related: [],
        },
      }),
    },
  }
})

const { GET } = await import("./route")

describe("la imagen para historias", () => {
  it("la guarda la CDN una hora (armarla gasta CPU)", async () => {
    const res = await GET(new Request("http://x/blog/consejos/historia"), { params: Promise.resolve({ slug: "consejos" }) })
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toContain("s-maxage=3600")
    expect(res.headers.get("content-disposition")).toBeNull()
  })
})
