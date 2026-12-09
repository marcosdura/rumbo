// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest"
import { api } from "./api"

afterEach(() => vi.unstubAllGlobals())

describe("api en el servidor", () => {
  it("corta un backend colgado: cada pedido lleva un tiempo límite", async () => {
    const fetchMock = vi.fn(async () => new Response("[]", { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    await api.get("/spots")
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it("si quien llama pasa su propia señal, se usa esa", async () => {
    const fetchMock = vi.fn(async () => new Response("[]", { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const own = new AbortController().signal
    await api.get("/spots", { signal: own })
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].signal).toBe(own)
  })
})
