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
// El mapa (Leaflet) no corre en jsdom: alcanza con saber cuántos puntos recibe.
vi.mock("next/dynamic", () => ({ default: () => ({ points }: { points: unknown[] }) => <div data-testid="track-map">{points.length} puntos</div> }))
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

const { default: TrekkingRoutePage, generateMetadata } = await import("./page")
const params = Promise.resolve({ slug: "arequita", routeSlug: "cumbre" })

const route = {
  id: 1, name: "Cumbre", slug: "cumbre", distance_km: 4, duration_hours: 1.5, difficulty: "moderado",
  elevation_gain: null, elevation_loss: null, max_altitude: 300, min_altitude: null,
  route_type: "circular", technical_level: null, physical_demand: null, description: null,
  photos: [] as { id: number; cloudinary_public_id: string }[], photo_slots: 3,
  track: null as unknown, track_pending: false,
}
const spot = { id: 7, name: "Cerro Arequita", slug: "arequita", department: "Lavalleja", trekking_detail: { bathrooms: true } }

afterEach(() => { page = null; requested = []; down = false })

describe("metadata de la ruta", () => {
  it("con los datos de la ruta", async () => {
    page = { route, spot, others: [] }
    const meta = await generateMetadata({ params })
    expect(meta.title).toBe("Cumbre — Trekking en Cerro Arequita | Rumbo")
    expect(meta.description).toBe("Ruta de trekking: 4 km, 1.5 h, dificultad moderado.")
  })

  it("con descripción, la usa", async () => {
    page = { route: { ...route, description: "Sube por el bosque hasta la cruz." }, spot, others: [] }
    expect((await generateMetadata({ params })).description).toBe("Sube por el bosque hasta la cruz.")
  })

  it("si no existe, sin undefined en la descripción", async () => {
    const meta = await generateMetadata({ params })
    expect(meta.title).toBe("Página no encontrada | Rumbo")
    expect(meta.description).toBe("Ruta de trekking en Uruguay.")
  })
})

describe("página de la ruta", () => {
  it("se busca dentro de su lugar", async () => {
    page = { route, spot, others: [] }
    render(await TrekkingRoutePage({ params }))
    expect(requested.at(-1)).toBe("/routes/page/arequita/cumbre")
  })

  it("solo los datos que se saben, con coma decimal", async () => {
    page = { route, spot, others: [] }
    render(await TrekkingRoutePage({ params }))
    expect(screen.getByText("1,5 h")).toBeTruthy()
    expect(screen.getByText("300 m")).toBeTruthy()
    expect(screen.queryByText("Desnivel +")).toBeNull()
    expect(screen.queryByText("—")).toBeNull()
  })

  it("fotos arriba de todo; debajo, los datos y las características juntos en pills", async () => {
    page = { route, spot, others: [] }
    const { container } = render(await TrekkingRoutePage({ params }))
    const body = container.querySelector(".trail-body")!
    expect(body.firstElementChild!.textContent).toContain("Fotos")
    const facts = body.children[1]
    expect(facts.className).toBe("trail-facts")
    // Distancia y duración (datos) en la misma fila que dificultad y circular.
    for (const text of ["4 km", "1,5 h", "🟡 Moderado", "🔁 circular"]) expect(facts.textContent).toContain(text)
    expect(screen.queryByText("Características de la ruta")).toBeNull()
    // Los datos, como las pills del sector (no recuadros grandes).
    expect(facts.querySelector(".trail-stats-compact")).toBeTruthy()
    expect(container.querySelector(".trail-stats")).toBeNull()
    // Todas son la Pill de la app (con su hover y sin seleccionar el texto).
    const pills = [...facts.querySelectorAll(".pill-hover")] as HTMLElement[]
    expect(pills.map(p => p.textContent)).toEqual(expect.arrayContaining(["📏4 kmDistancia", "⏱️1,5 hDuración", "🟡 Moderado", "🔁 circular"]))
    expect(pills.length).toBe(facts.querySelectorAll("li").length + 2)
    expect(pills.every(p => p.style.userSelect === "none")).toBe(true)
    // Blancas como las cards (contrastan con el fondo); las de color, con su color.
    const bg = (text: string) => pills.find(p => p.textContent!.includes(text))!.style.background
    for (const text of ["4 km", "1,5 h", "300 m", "circular"]) expect(bg(text)).toBe("rgb(255, 255, 255)")
    expect(bg("Moderado")).not.toBe("rgb(255, 255, 255)")
  })

  it("las características del lugar dicen de qué lugar son", async () => {
    page = { route, spot, others: [] }
    render(await TrekkingRoutePage({ params }))
    expect(screen.getByText("Características de Cerro Arequita")).toBeTruthy()
    expect(screen.queryByText("Características del lugar")).toBeNull()
  })

  it("muestra la descripción con sus párrafos", async () => {
    page = { route: { ...route, description: "Sube por el bosque.\n\nOjo con la bajada." }, spot, others: [] }
    render(await TrekkingRoutePage({ params }))
    expect(screen.getByText(/Sube por el bosque/).textContent).toBe("Sube por el bosque.\n\nOjo con la bajada.")
  })

  it("vuelve al lugar y Compartir abre el modal", async () => {
    page = { route, spot, others: [] }
    render(await TrekkingRoutePage({ params }))
    expect(screen.getByRole("link", { name: "← Cerro Arequita" }).getAttribute("href")).toBe("/spots/arequita")
    fireEvent.click(screen.getByRole("button", { name: "🔗 Compartir" }))
    expect(screen.getByText("Copiar link")).toBeTruthy()
  })

  it("si no existe, 404 (antes quedaba cargando para siempre)", async () => {
    await expect(TrekkingRoutePage({ params })).rejects.toThrow("404")
  })

  it("si la API falla no dice que no existe: el error sigue hasta la pantalla de error", async () => {
    down = true
    await expect(TrekkingRoutePage({ params })).rejects.toThrow("caído")
  })
})

describe("fotos de la ruta", () => {
  it("sin fotos invita a subir las primeras", async () => {
    page = { route, spot, others: [] }
    render(await TrekkingRoutePage({ params }))
    expect(screen.getByText("Esta ruta todavía no tiene fotos. ¿La hiciste? Sumá las tuyas.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "＋ Subir fotos" })).toBeTruthy()
  })

  it("con fotos las muestra y ofrece sumar más si hay lugar", async () => {
    page = { route: { ...route, photos: [{ id: 1, cloudinary_public_id: "rumbo/spots/7/a" }], photo_slots: 2 }, spot, others: [] }
    render(await TrekkingRoutePage({ params }))
    expect(screen.getByAltText("Cumbre 1")).toBeTruthy()
    expect(screen.getByRole("button", { name: "＋ Sumar fotos" })).toBeTruthy()
  })

  it("sin lugar para más: no ofrece subir", async () => {
    page = { route: { ...route, photo_slots: 0 }, spot, others: [] }
    render(await TrekkingRoutePage({ params }))
    expect(screen.queryByRole("button", { name: /Subir fotos|Sumar fotos/ })).toBeNull()
    expect(screen.getByText(/Hay fotos en revisión/)).toBeTruthy()
  })
})

describe("recorrido de la ruta", () => {
  it("con recorrido, el mapa; sin, la invitación", async () => {
    page = { route: { ...route, track: { points: [[1, 2, null], [3, 4, null], [5, 6, null]], distance_km: 2, elevation_gain: null, elevation_loss: null } }, spot, others: [] }
    const { unmount } = render(await TrekkingRoutePage({ params }))
    expect(screen.getByTestId("track-map").textContent).toBe("3 puntos")
    unmount()
    page = { route, spot, others: [] }
    render(await TrekkingRoutePage({ params }))
    expect(screen.getByRole("button", { name: "＋ Subir el recorrido (GPX)" })).toBeTruthy()
  })
})

describe("para seguir navegando y compartir", () => {
  it("las otras rutas del lugar", async () => {
    page = { route, spot, others: [{ name: "Al mirador", slug: "al-mirador", distance_km: 2.5, difficulty: "fácil" }] }
    render(await TrekkingRoutePage({ params }))
    const link = screen.getByRole("link", { name: /Al mirador/ })
    expect(link.getAttribute("href")).toBe("/spots/arequita/rutas/al-mirador")
    expect(link.textContent).toContain("2,5 km · fácil")
    expect(screen.getByText("Otras rutas en Cerro Arequita")).toBeTruthy()
  })

  it("sin otras, no aparece la sección", async () => {
    page = { route, spot, others: [] }
    render(await TrekkingRoutePage({ params }))
    expect(screen.queryByText(/Otras rutas/)).toBeNull()
  })

  it("al compartir: la primera foto de la ruta; si no tiene, la del lugar", async () => {
    vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "rumbo")
    page = { route: { ...route, photos: [{ id: 1, cloudinary_public_id: "rumbo/spots/7/ruta" }] }, spot: { ...spot, image: "rumbo/spots/7/lugar" }, others: [] }
    let og = (await generateMetadata({ params })).openGraph?.images as { url: string }[]
    expect(og[0].url).toBe("https://res.cloudinary.com/rumbo/image/upload/c_fill,g_auto,w_1200,h_630,q_auto,f_jpg/rumbo/spots/7/ruta")
    page = { route, spot: { ...spot, image: "rumbo/spots/7/lugar" }, others: [] }
    og = (await generateMetadata({ params })).openGraph?.images as { url: string }[]
    expect(og[0].url).toContain("/rumbo/spots/7/lugar")
    vi.unstubAllEnvs()
  })
})

describe("SEO", () => {
  it("canónica, og:url y título sin espacios de más", async () => {
    page = { route: { ...route, name: "Cumbre " }, spot, others: [] }
    const meta = await generateMetadata({ params })
    expect(meta.title).toBe("Cumbre — Trekking en Cerro Arequita | Rumbo")
    expect(meta.alternates?.canonical).toBe("/spots/arequita/rutas/cumbre")
    expect(meta.openGraph?.url).toBe("/spots/arequita/rutas/cumbre")
  })

  it("datos estructurados: el atractivo dentro de su lugar y las migas de pan", async () => {
    page = { route: { ...route, name: "Cumbre " }, spot, others: [] }
    const { container } = render(await TrekkingRoutePage({ params }))
    const [attraction, crumbs] = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!)
    expect(attraction["@type"]).toBe("TouristAttraction")
    expect(attraction.name).toBe("Cumbre")
    expect(attraction.containedInPlace.url).toBe("https://rumboapp.uy/spots/arequita")
    expect(crumbs.itemListElement.map((i: { name: string }) => i.name)).toEqual(["Inicio", "Cerro Arequita", "Cumbre"])
  })
})
