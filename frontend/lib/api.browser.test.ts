import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiError, INVALID_DATA_MESSAGE, api } from "./api"

afterEach(() => vi.unstubAllGlobals())

describe("api en el navegador", () => {
  it("sin tiempo límite: la persona ve que está cargando", async () => {
    const fetchMock = vi.fn(async () => new Response("[]", { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    await api.get("/spots")
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].signal).toBeUndefined()
  })

  it("un dato inválido (422 con la lista de FastAPI) se lee, no es [object Object]", async () => {
    const detail = [{ type: "string_too_long", loc: ["query", "q"], msg: "String should have at most 80 characters" }]
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail }), { status: 422 })))
    const err = await api.get("/spots").catch(e => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(422)
    expect(err.message).toBe(INVALID_DATA_MESSAGE)
  })

  it("una regla propia del backend (\"Value error, …\") muestra su mensaje", async () => {
    const detail = [{ type: "value_error", loc: ["body", "name"], msg: "Value error, El nombre tiene que tener letras o números." }]
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail }), { status: 422 })))
    expect((await api.post("/spots", {}).catch(e => e)).message).toBe("El nombre tiene que tener letras o números.")
  })

  it("el detail de texto del backend se muestra tal cual; sin detail, el código", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: "Ya existe" }), { status: 409 })))
    expect((await api.get("/x").catch(e => e)).message).toBe("Ya existe")
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Internal Server Error", { status: 500 })))
    expect((await api.get("/x").catch(e => e)).message).toBe("Error 500")
  })
})
