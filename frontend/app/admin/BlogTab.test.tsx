import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"

const push = vi.fn()
const post = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))
vi.mock("@/lib/api", () => {
  class ApiError extends Error { constructor(public status: number, m: string) { super(m) } }
  return { ApiError, api: { get: async () => ({ data: [] }), post: (...a: unknown[]) => post(...a) } }
})
const { ApiError } = await import("@/lib/api")
const { default: BlogTab } = await import("./BlogTab")

const upload = async (text: string) => {
  render(<BlogTab token="t" />)
  const file = new File([text], "nota.json", { type: "application/json" })
  await act(async () => { fireEvent.change(screen.getByLabelText("Archivo de la nota"), { target: { files: [file] } }) })
}
afterEach(() => { push.mockClear(); post.mockReset() })

describe("Subir una nota ya armada", () => {
  it("se abre en el editor para revisarla", async () => {
    post.mockResolvedValue({ data: { id: 7 } })
    await upload('{"title":"Parques"}')
    expect(post).toHaveBeenCalledWith("/admin/blog/import", { title: "Parques" }, { token: "t" })
    expect(push).toHaveBeenCalledWith("/admin/blog/7")
  })

  it("un archivo que no es una nota no se manda", async () => {
    await upload("hola")
    expect(screen.getByRole("alert").textContent).toContain("no es una nota")
    expect(post).not.toHaveBeenCalled()
  })

  it("si el backend la rechaza, dice por qué", async () => {
    post.mockRejectedValue(new ApiError(409, "Ya hay otra nota con el link /blog/x"))
    await upload("{}")
    expect(screen.getByRole("alert").textContent).toContain("Ya hay otra nota")
    expect(push).not.toHaveBeenCalled()
  })
})
