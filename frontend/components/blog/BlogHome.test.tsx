import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import type { BlogSummary } from "@/lib/blog"

vi.mock("next-cloudinary", () => ({ CldImage: () => null }))

const { default: BlogHome } = await import("./BlogHome")

const card = (slug: string, category: BlogSummary["category"], featured = false): BlogSummary => ({
  slug, title: `Nota ${slug}`, summary: null, cover_image: null, category, region: null, featured,
  published_at: "2026-11-01T12:00:00Z", updated_at: null, reading_minutes: 3, points_count: 0, has_map: false,
})

const posts = [card("a", "rutas"), card("b", "consejos", true), card("c", "rutas")]
const titles = () => screen.getAllByRole("heading", { level: 3 }).map(h => h.textContent)

describe("Inicio del blog", () => {
  it("la destacada primero y después el resto", () => {
    render(<BlogHome posts={posts} />)
    expect(titles()).toEqual(["Nota b", "Nota a", "Nota c"])
    expect(screen.getByRole("link", { name: /Nota b/ }).className).toContain("is-featured")
  })

  it("las categorías como tarjetas: filtran y dejan el link para compartir", () => {
    render(<BlogHome posts={posts} />)
    fireEvent.click(screen.getByRole("button", { name: /Rutas.*2 guías/ }))
    expect(titles()).toEqual(["Nota a", "Nota c"])
    expect(window.location.search).toBe("?categoria=rutas")
    expect(screen.getByText(/2 guías en/)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Ver todas" }))
    expect(titles()).toHaveLength(3)
    expect(window.location.search).toBe("")
  })

  it("sin filtros: una sección por categoría, sin repetir la destacada", () => {
    render(<BlogHome posts={posts} />)
    expect(screen.getByRole("heading", { level: 2, name: /Rutas/ })).toBeTruthy()
    // La de Consejos es la destacada: su sección queda vacía y no aparece.
    expect(screen.queryByRole("heading", { level: 2, name: /^💡 Consejos/ })).toBeNull()
  })

  it("solo las categorías que tienen notas", () => {
    render(<BlogHome posts={posts} />)
    expect(screen.queryByRole("button", { name: /Equipo/ })).toBeNull()
  })

  it("entrando con la categoría en el link", () => {
    render(<BlogHome posts={posts} initialCategory="consejos" />)
    expect(titles()).toEqual(["Nota b"])
  })

  it("sin notas, invita a Instagram", () => {
    render(<BlogHome posts={[]} />)
    expect(screen.getByRole("link", { name: "Instagram" })).toBeTruthy()
  })
})

describe("Con muchas notas", () => {
  const many = Array.from({ length: 16 }, (_, i) => ({
    ...card(`n${i}`, "rutas"), title: i === 3 ? "Cerro Arequita" : `Nota n${i}`,
    region: i % 2 ? "Rocha" : "Lavalleja",
  }))

  it("buscar filtra sin tildes y avisa si no hay nada", () => {
    render(<BlogHome posts={many} />)
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar en el blog" }), { target: { value: "aréquita" } })
    expect(titles()).toEqual(["Cerro Arequita"])
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar en el blog" }), { target: { value: "zzz" } })
    expect(screen.getByText(/No hay notas con eso/)).toBeTruthy()
  })

  it("cada sección muestra 3; «Ver las N» lleva a todas, de a 12", () => {
    render(<BlogHome posts={many} />)
    // La destacada + 3 de la sección Rutas.
    expect(titles()).toHaveLength(4)
    fireEvent.click(screen.getByRole("button", { name: "Ver las 16 →" }))
    expect(titles()).toHaveLength(12)
    fireEvent.click(screen.getByRole("button", { name: "Ver más notas (4)" }))
    expect(titles()).toHaveLength(16)
    fireEvent.change(screen.getByRole("combobox", { name: "Zona" }), { target: { value: "Rocha" } })
    expect(titles()).toHaveLength(8)
  })

  it("por zona, con cuántas guías tiene cada una", () => {
    render(<BlogHome posts={many} />)
    fireEvent.click(screen.getByRole("button", { name: "Rocha 8" }))
    expect(titles()).toHaveLength(8)
  })
})
