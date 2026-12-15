import { afterEach, describe, expect, it, vi } from "vitest"

let session: unknown = { user: { name: "x" } }
const revalidateTag = vi.fn()
vi.mock("next-auth", () => ({ getServerSession: async () => session }))
vi.mock("@/app/api/auth/[...nextauth]/route", () => ({ authOptions: {} }))
vi.mock("next/cache", () => ({ revalidateTag: (...a: unknown[]) => revalidateTag(...a) }))

const { POST } = await import("./route")

afterEach(() => { session = { user: { name: "x" } }; revalidateTag.mockClear() })

describe("descartar las listas guardadas de lugares", () => {
  it("la próxima visita no recibe la copia vieja", async () => {
    expect((await POST()).status).toBe(200)
    expect(revalidateTag).toHaveBeenCalledWith("places", { expire: 0 })
  })

  it("sin sesión no", async () => {
    session = null
    expect((await POST()).status).toBe(401)
    expect(revalidateTag).not.toHaveBeenCalled()
  })
})
