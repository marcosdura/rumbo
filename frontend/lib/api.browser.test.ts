import { afterEach, describe, expect, it, vi } from "vitest"
import { api } from "./api"

afterEach(() => vi.unstubAllGlobals())

describe("api en el navegador", () => {
  it("sin tiempo límite: la persona ve que está cargando", async () => {
    const fetchMock = vi.fn(async () => new Response("[]", { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    await api.get("/spots")
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].signal).toBeUndefined()
  })
})
