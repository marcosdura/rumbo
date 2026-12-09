import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import type { BlogSummary } from "@/lib/blog"

vi.mock("next-cloudinary", () => ({ CldImage: () => null }))
const { default: HomeGuides } = await import("./HomeGuides")

const card = (slug: string): BlogSummary => ({
  slug, title: `Guía ${slug}`, summary: null, cover_image: null, category: "rutas", region: null, featured: false,
  published_at: "2026-11-01T12:00:00Z", updated_at: null, reading_minutes: 3, points_count: 0, has_map: false,
})

describe("Del blog, en el inicio", () => {
  it("las últimas guías y el link a todas", () => {
    render(<HomeGuides posts={[card("a"), card("b")]} />)
    expect(screen.getByRole("heading", { name: "Guías para tu próxima salida" })).toBeTruthy()
    expect(screen.getAllByRole("heading", { level: 3 }).map(h => h.textContent)).toEqual(["Guía a", "Guía b"])
    expect(screen.getByRole("link", { name: "Ver todas las guías →" }).getAttribute("href")).toBe("/blog")
  })

  it("sin guías, no se muestra", () => {
    const { container } = render(<HomeGuides posts={[]} />)
    expect(container.innerHTML).toBe("")
  })
})
