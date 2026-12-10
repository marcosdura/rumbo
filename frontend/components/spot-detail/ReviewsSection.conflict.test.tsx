import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"

// Otra pestaña cambió la reseña mientras se escribía en esta: antes quedaba
// un error que no se iba con reintentar (409 al publicar, 404 al editar o
// borrar).
let mine: { id: number; rating: number; comment: string } | null = null
let reviews: { id: number; rating: number; comment: string; is_mine: boolean; created_at: string; user: { name: string } }[] = []
const calls: string[] = []
let postStatus = 0
let patchStatus = 0
let delStatus = 0

vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { id_token: "tok" } }) }))
vi.mock("@/components/layout/AuthModal", () => ({ default: () => null }))
vi.mock("@/components/ui/ReportButton", () => ({ default: () => null }))
vi.mock("@/lib/analytics", () => ({ trackEvent: () => {} }))
vi.mock("@/lib/api", async (orig) => {
  const { ApiError } = await orig<typeof import("@/lib/api")>()
  const answer = (status: number, call: string) => {
    calls.push(call)
    return status ? Promise.reject(new ApiError(status, "x")) : Promise.resolve({ data: { id: 9 } })
  }
  return {
    ApiError,
    api: {
      get: (url: string) => Promise.resolve(url.endsWith("/summary")
        ? { data: { average: null, total: 0, my_review: mine } }
        : { data: reviews, totalCount: reviews.length }),
      post: (url: string) => answer(postStatus, `POST ${url}`),
      patch: (url: string) => answer(patchStatus, `PATCH ${url}`),
      del: (url: string) => answer(delStatus, `DELETE ${url}`),
    },
  }
})

const { default: ReviewsSection } = await import("./ReviewsSection")
const flush = () => act(() => new Promise(r => setTimeout(r, 0)))

afterEach(() => { mine = null; reviews = []; calls.length = 0; postStatus = patchStatus = delStatus = 0 })

describe("reseñas cambiadas en otra pestaña", () => {
  it("publicar cuando ya había una (409): pasa a editar esa, con lo escrito", async () => {
    render(<ReviewsSection spotId={12} />)
    await flush()
    fireEvent.click(screen.getByRole("button", { name: "✏️ Escribir una reseña" }))
    fireEvent.click(screen.getByLabelText("4 estrellas"))
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Muy lindo" } })
    // Mientras tanto, en otra pestaña, publicó una.
    postStatus = 409
    mine = { id: 9, rating: 2, comment: "Otra" }
    fireEvent.click(screen.getByRole("button", { name: "Publicar reseña" }))
    await flush()
    expect(screen.getByRole("status").textContent).toContain("Ya tenías una reseña acá")
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Muy lindo")
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }))
    await flush()
    expect(calls).toEqual(["POST /reviews/12", "PATCH /reviews/9"])
    expect(screen.queryByRole("textbox")).toBeNull()
  })

  it("editar una que se borró (404): se publica de nuevo", async () => {
    mine = { id: 9, rating: 3, comment: "Antes" }
    render(<ReviewsSection spotId={12} />)
    await flush()
    fireEvent.click(screen.getByRole("button", { name: "✏️ Editar mi reseña" }))
    patchStatus = 404
    mine = null
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }))
    await flush()
    expect(screen.getByRole("status").textContent).toContain("se había borrado")
    fireEvent.click(screen.getByRole("button", { name: "Publicar reseña" }))
    await flush()
    expect(calls).toEqual(["PATCH /reviews/9", "POST /reviews/12"])
  })

  it("borrar una que ya no estaba (404): se cierra sin error", async () => {
    mine = { id: 9, rating: 3, comment: "Antes" }
    reviews = [{ id: 9, rating: 3, comment: "Antes", is_mine: true, created_at: "2026-01-01T00:00:00", user: { name: "Yo" } }]
    render(<ReviewsSection spotId={12} />)
    await flush()
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }))
    delStatus = 404
    reviews = []
    mine = null
    fireEvent.click(screen.getAllByRole("button", { name: "Eliminar" }).at(-1)!)
    await flush()
    expect(screen.queryByText("¿Eliminar tu reseña?")).toBeNull()
    expect(screen.queryByText(/No se pudo eliminar/)).toBeNull()
  })
})
