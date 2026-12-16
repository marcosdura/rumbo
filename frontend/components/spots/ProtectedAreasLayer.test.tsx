import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"

const map = { getZoom: () => 7, fitBounds: vi.fn(), setView: vi.fn(), closePopup: vi.fn() }
vi.mock("react-leaflet", () => ({
  Marker: ({ children, title }: { children: React.ReactNode; title: string }) => <div data-testid="tree" title={title}>{children}</div>,
  Polygon: () => <div data-testid="outline" />,
  Popup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tooltip: () => null,
  useMap: () => map,
  useMapEvents: () => map,
}))
vi.mock("leaflet", () => ({ default: { divIcon: () => ({}), latLngBounds: (p: unknown) => p } }))
let posts: { slug: string }[] = []
vi.mock("@/lib/api", () => ({ api: { get: async () => ({ data: posts }) } }))

const { default: Layer, ProtectedAreasButton, useProtectedAreas } = await import("./ProtectedAreasLayer")
const { URUGUAY_BOUNDS } = await import("@/lib/protectedAreas")

const area = { slug: "hum", name: "Hum", category: "Parque nacional", department: "Soriano", hectares: 2340, summary: "Islas.", lat: -33.4, lng: -58.3 }
const spots = [{ id: 1, slug: "cerca", name: "Camping cerca", lat: -33.41, lng: -58.3 }, { id: 2, slug: "lejos", name: "Lejos", lat: -31, lng: -56 }]

function Map() {
  const areas = useProtectedAreas()
  return <>{areas.shown && <Layer areas={areas.list} guide={areas.guide} spots={spots} />}<ProtectedAreasButton state={areas} /></>
}
const press = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: /Áreas protegidas/ })) })

afterEach(() => { posts = []; vi.unstubAllGlobals(); map.fitBounds.mockClear() })

describe("Áreas protegidas en el mapa", () => {
  it("apagada al entrar; al prenderla muestra el país entero, y se apaga", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [area] })))
    render(<Map />)
    expect(screen.queryByTestId("tree")).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
    await press()
    expect(map.fitBounds).toHaveBeenCalledWith(URUGUAY_BOUNDS, expect.anything())
    expect(screen.getByText("Soriano · 2340 ha", { normalizer: s => s.replace(/[.,](?=\d)/, "") })).toBeTruthy()
    expect(screen.getByText("Ubicación aproximada")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Camping cerca" }).getAttribute("href")).toBe("/spots/cerca")
    expect(screen.queryByText("Lejos")).toBeNull()
    await press()
    expect(screen.queryByTestId("tree")).toBeNull()
  })

  it("el link a la guía, solo si está publicada", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [area] })))
    const { unmount } = render(<Map />)
    await press()
    expect(screen.queryByText(/Cómo visitarla/)).toBeNull()
    unmount()
    posts = [{ slug: "parques-y-areas-protegidas-de-uruguay" }]
    render(<Map />)
    await press()
    expect(screen.getByText(/Cómo visitarla/).getAttribute("href")).toBe("/blog/parques-y-areas-protegidas-de-uruguay#punto-hum")
  })

  it("si no se pueden bajar, lo dice y se puede reintentar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500 })))
    render(<Map />)
    await press()
    expect(screen.getByRole("alert")).toBeTruthy()
    expect(screen.getByRole("button", { name: /Áreas protegidas/ }).getAttribute("aria-pressed")).toBe("false")
  })
})
