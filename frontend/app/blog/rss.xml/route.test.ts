// @vitest-environment node
import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/api", () => ({
  api: {
    get: async () => ({
      data: [{
        slug: "refugios", title: "Refugios & <montaña>", summary: "Dos días.", cover_image: null, category: "refugios",
        region: null, featured: false, published_at: "2026-11-01T12:00:00Z", updated_at: null, reading_minutes: 3,
        points_count: 0, has_map: false,
      }],
    }),
  },
}))

const { GET } = await import("./route")

describe("el feed RSS del blog", () => {
  it("lista las notas, escapadas, con su link", async () => {
    const res = await GET()
    expect(res.headers.get("content-type")).toContain("application/rss+xml")
    const xml = await res.text()
    expect(xml).toContain("<title>Refugios &amp; &lt;montaña&gt;</title>")
    expect(xml).toMatch(/<link>https?:\/\/[^<]+\/blog\/refugios<\/link>/)
    expect(xml).toContain("<pubDate>Sun, 01 Nov 2026 12:00:00 GMT</pubDate>")
  })
})
