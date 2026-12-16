import { describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"

const group = { addLayer: vi.fn() }
const map = {
  getZoom: () => 7, fitBounds: vi.fn(), setView: vi.fn(), invalidateSize: vi.fn(),
  addLayer: vi.fn(), removeLayer: vi.fn(),
}
const Box = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>
vi.mock("react-leaflet", () => ({
  MapContainer: Box, Popup: Box, Marker: Box, Polygon: Box,
  TileLayer: () => null, Tooltip: () => null, Circle: () => null, CircleMarker: () => null,
  useMap: () => map, useMapEvents: () => map,
}))
vi.mock("leaflet", () => {
  const marker = { on: () => marker, bindPopup: () => marker, setIcon: () => marker, setZIndexOffset: () => marker }
  return { default: { divIcon: (o: unknown) => o, svg: () => ({}), latLngBounds: (p: unknown) => p, marker: () => marker, markerClusterGroup: () => group } }
})
vi.mock("leaflet.markercluster", () => ({}))
vi.mock("leaflet/dist/leaflet.css", () => ({}))
vi.mock("leaflet.markercluster/dist/MarkerCluster.css", () => ({}))
vi.mock("leaflet.markercluster/dist/MarkerCluster.Default.css", () => ({}))
vi.mock("@/lib/api", () => ({ api: { get: async () => ({ data: [] }) } }))

const { default: SpotsMap } = await import("./SpotsMap")

describe("los lugares y las áreas protegidas no se pisan", () => {
  it("al prender las áreas se ocultan los lugares; al apagarlas vuelven", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [] })))
    render(<SpotsMap spots={[{ id: 1, slug: "a", name: "A", department: "Rocha", lat: -34, lng: -54 }]} />)
    const press = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: /Áreas protegidas/ })) })
    expect(map.addLayer).toHaveBeenCalledTimes(1)
    await press()
    expect(map.removeLayer).toHaveBeenCalledWith(group)
    expect(map.addLayer).toHaveBeenCalledTimes(1)
    await press()
    expect(map.addLayer).toHaveBeenCalledTimes(2)
    vi.unstubAllGlobals()
  })
})
