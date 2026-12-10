import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const post = vi.fn()
const del = vi.fn()
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), getSession: vi.fn(async () => null) }))
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }))
vi.mock("@/lib/api", async (orig) => {
  const real = await orig<typeof import("@/lib/api")>()
  return { ...real, api: { ...real.api, post: (...a: unknown[]) => post(...a), del: (...a: unknown[]) => del(...a) } }
})

import { ApiError } from "@/lib/api"
import type { SpotListItem } from "@/lib/types"
import { useFavoritesStore } from "./favoritesStore"

const spot = (id: number) => ({ id, name: `Lugar ${id}` }) as SpotListItem
const ids = () => useFavoritesStore.getState().favorites.map(f => f.id)

beforeEach(() => useFavoritesStore.setState({ favorites: [spot(1), spot(2)] }))
afterEach(() => { post.mockReset(); del.mockReset() })

describe("favoritos", () => {
  it("quitar uno que ya no estaba (404, se quitó en otra pestaña) no lo vuelve a mostrar guardado", async () => {
    del.mockRejectedValue(new ApiError(404, "Favorito no encontrado"))
    await useFavoritesStore.getState().removeFavorite(1, "t")
    expect(ids()).toEqual([2])
  })

  it("si quitar falla de verdad, vuelve solo ese lugar", async () => {
    del.mockRejectedValue(new ApiError(500, "Error 500"))
    await useFavoritesStore.getState().removeFavorite(1, "t")
    expect(ids().sort()).toEqual([1, 2])
  })

  it("si agregar falla, se saca solo ese: no pisa lo que cambió mientras tanto", async () => {
    let fail!: (e: unknown) => void
    post.mockReturnValue(new Promise((_, reject) => { fail = reject }))
    del.mockResolvedValue({ data: null })
    const adding = useFavoritesStore.getState().addFavorite(spot(3), "t")
    // Mientras tanto quita otro.
    await useFavoritesStore.getState().removeFavorite(2, "t")
    fail(new ApiError(500, "Error 500"))
    await adding
    expect(ids()).toEqual([1])
  })

  it("agregar uno que ya estaba en el servidor (409) lo deja guardado", async () => {
    post.mockRejectedValue(new ApiError(409, "Ya está en favoritos"))
    await useFavoritesStore.getState().addFavorite(spot(3), "t")
    expect(ids()).toEqual([1, 2, 3])
  })

  it("al cerrar sesión no queda nada: ni en memoria ni en el navegador", async () => {
    post.mockResolvedValue({ data: null })
    await useFavoritesStore.getState().addFavorite(spot(3), "t")
    expect(localStorage.getItem("rumbo_favorites")).toContain("Lugar 3")
    useFavoritesStore.getState().clear()
    expect(ids()).toEqual([])
    expect(localStorage.getItem("rumbo_favorites")).toBeNull()
  })
})
