import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

// API simulada con valores comunes, no vi.fn: devuelve la página o un 404.
let page: unknown = null
let requested: string[] = []
let down = false
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("404") } }))
vi.mock("@/components/layout/Navbar", () => ({ default: () => null }))
vi.mock("@/components/layout/Footer", () => ({ default: () => null }))
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null }) }))
vi.mock("next-cloudinary", () => ({ CldImage: ({ alt }: { alt: string }) => <img alt={alt} /> }))
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error { constructor(public status: number, m: string) { super(m) } },
  api: {
    get: async (url: string) => {
      requested.push(url)
      const { ApiError } = await import("@/lib/api")
      if (down) throw new ApiError(503, "caído")
      if (!page) throw new ApiError(404, "No encontrado")
      return { data: page }
    },
  },
}))

const { default: SectorPage, generateMetadata } = await import("./page")
const params = Promise.resolve({ slug: "arequita", sectorSlug: "norte" })

const sector = {
  id: 5, spot_id: 12, name: "Norte", slug: "norte", type: "Deportiva", restrictions: null, max_altitude: null,
  routes_count: 2, min_grade: "5b", max_grade: "6c", approach_minutes: 90, sun_exposure: "mixto", rock_type: null,
  photos: [], photo_slots: 3,
}
const spot = { id: 12, name: "Cerro Arequita", slug: "arequita", department: "Lavalleja" }
const routes = [
  { id: 1, name: "Fisura", grade: "6a", bolts: 8, length: 20, description: null, photos: [], photo_slots: 3 },
  { id: 2, name: "Techo", grade: "6c", bolts: null, length: null, description: "Sale por el techo.\n\nOjo con el último seguro.", photos: [{ id: 9, cloudinary_public_id: "rumbo/spots/12/b" }], photo_slots: 2 },
]

afterEach(() => { page = null; requested = []; down = false })

describe("metadata del sector", () => {
  it("cuenta las vías con routes_count", async () => {
    page = { sector: { ...sector, routes_count: 8 }, spot, routes, others: [] }
    const meta = await generateMetadata({ params })
    expect(meta.title).toBe("Norte — Escalada en Cerro Arequita | Rumbo")
    expect(meta.description).toBe("Sector de escalada: 8 vías, graduación 5b–6c.")
  })

  it("si no existe, usa el slug y una descripción genérica", async () => {
    const meta = await generateMetadata({ params })
    expect(meta.title).toBe("Página no encontrada | Rumbo")
    expect(meta.description).toBe("Sector de escalada en Uruguay.")
  })
})

describe("página del sector", () => {
  it("se busca dentro de su lugar y muestra sus vías", async () => {
    page = { sector, spot, routes, others: [] }
    render(await SectorPage({ params }))
    expect(requested.at(-1)).toBe("/sectors/page/arequita/norte")
    expect(screen.getByText("Fisura")).toBeTruthy()
    expect(screen.getByText("Vías — 2")).toBeTruthy()
  })

  it("cualquiera puede sugerir una vía", async () => {
    page = { sector, spot, routes, others: [] }
    render(await SectorPage({ params }))
    expect(screen.getByRole("link", { name: "＋ Sugerir una vía" }).getAttribute("href")).toBe("/agregar-lugar?sumar=via&spot=12&sector=5")
  })

  it("solo los datos que se saben", async () => {
    page = { sector, spot, routes, others: [] }
    render(await SectorPage({ params }))
    expect(screen.getByText("1 h 30 min")).toBeTruthy()
    expect(screen.getByText("Sol y sombra")).toBeTruthy()
    expect(screen.queryByText("Roca")).toBeNull()
    expect(screen.queryByText("Altitud")).toBeNull()
  })

  it("las restricciones van como aviso; sin características no dice nada", async () => {
    page = { sector: { ...sector, type: null, restrictions: "Cerrado de agosto a noviembre." }, spot, routes, others: [] }
    render(await SectorPage({ params }))
    expect(screen.getByRole("note").textContent).toBe("⚠️ Restricciones: Cerrado de agosto a noviembre.")
    expect(screen.queryByText("Sin características registradas.")).toBeNull()
  })

  it("las fotos van arriba; los datos, debajo y en chico", async () => {
    page = { sector, spot, routes, others: [] }
    render(await SectorPage({ params }))
    const photos = screen.getByText("Fotos del sector")
    const stats = document.querySelector(".trail-stats-compact")!
    expect(stats).toBeTruthy()
    expect(document.querySelector(".trail-stats")).toBeNull()
    expect(photos.compareDocumentPosition(stats) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Sin repetir la etiqueta cuando el valor ya la dice ("2 vías", no "2 vías VÍAS").
    for (const li of stats.querySelectorAll("li")) {
      const label = li.querySelector(".trail-stats-compact-label")?.textContent?.toLowerCase()
      if (label) expect(li.querySelector("strong")!.textContent!.toLowerCase()).not.toContain(label)
    }
  })

  it("sin vías, lo dice", async () => {
    page = { sector: { ...sector, routes_count: 0 }, spot, routes: [], others: [] }
    render(await SectorPage({ params }))
    expect(screen.getByText("Todavía no hay vías cargadas en este sector.")).toBeTruthy()
  })

  it("si no existe, 404", async () => {
    await expect(SectorPage({ params })).rejects.toThrow("404")
  })

  it("si la API falla no dice que no existe: el error sigue hasta la pantalla de error", async () => {
    down = true
    await expect(SectorPage({ params })).rejects.toThrow("caído")
  })
})

describe("fotos del sector y de las vías", () => {
  it("el sector sin fotos invita a subir", async () => {
    page = { sector, spot, routes, others: [] }
    render(await SectorPage({ params }))
    expect(screen.getByText("Este sector todavía no tiene fotos. ¿Escalaste acá? Sumá las tuyas.")).toBeTruthy()
  })

  it("tocar una vía la abre: descripción completa, sus fotos y subir", async () => {
    page = { sector, spot, routes, others: [] }
    render(await SectorPage({ params }))
    const techo = screen.getByRole("button", { name: /Techo/ })
    expect(techo.getAttribute("aria-expanded")).toBe("false")
    fireEvent.click(techo)
    expect(techo.getAttribute("aria-expanded")).toBe("true")
    // La fila muestra la descripción cortada; abierta, completa con sus párrafos.
    expect(document.getElementById("via-2")!.querySelector("p")!.textContent).toBe("Sale por el techo.\n\nOjo con el último seguro.")
    expect(screen.getByAltText("Techo 1")).toBeTruthy()
    expect(screen.getAllByRole("button", { name: "＋ Sumar fotos" })).toHaveLength(1)
    fireEvent.click(techo)
    expect(screen.queryByAltText("Techo 1")).toBeNull()
  })

  it("una vía sin fotos invita a subir", async () => {
    page = { sector, spot, routes, others: [] }
    render(await SectorPage({ params }))
    fireEvent.click(screen.getByRole("button", { name: /Fisura/ }))
    expect(screen.getByText("Esta vía todavía no tiene fotos. ¿La escalaste? Sumá las tuyas.")).toBeTruthy()
  })
})

describe("otros sectores", () => {
  it("los otros sectores del lugar, con sus vías", async () => {
    page = { sector, spot, routes, others: [{ name: "Sur", slug: "sur", routes_count: 1 }] }
    render(await SectorPage({ params }))
    const link = screen.getByRole("link", { name: /Sur/ })
    expect(link.getAttribute("href")).toBe("/spots/arequita/sectores/sur")
    expect(link.textContent).toContain("1 vía")
  })
})

describe("SEO", () => {
  it("canónica, og:url y título sin espacios de más", async () => {
    page = { sector: { ...sector, name: "Norte " }, spot, routes, others: [] }
    const meta = await generateMetadata({ params })
    expect(meta.title).toBe("Norte — Escalada en Cerro Arequita | Rumbo")
    expect(meta.alternates?.canonical).toBe("/spots/arequita/sectores/norte")
    expect(meta.openGraph?.url).toBe("/spots/arequita/sectores/norte")
  })

  it("datos estructurados: el atractivo dentro de su lugar y las migas de pan", async () => {
    page = { sector: { ...sector, name: "Norte " }, spot, routes, others: [] }
    const { container } = render(await SectorPage({ params }))
    const [attraction, crumbs] = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!)
    expect(attraction["@type"]).toBe("TouristAttraction")
    expect(attraction.name).toBe("Norte")
    expect(attraction.containedInPlace.url).toBe("https://rumboapp.uy/spots/arequita")
    expect(crumbs.itemListElement.map((i: { name: string }) => i.name)).toEqual(["Inicio", "Cerro Arequita", "Norte"])
  })
})
