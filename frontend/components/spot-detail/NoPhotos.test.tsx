import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"

// Un lugar sin fotos: en su lugar, la invitación a sumar las primeras.
let session: { id_token: string } | null = { id_token: "t" }
let posted: { url: string; body: unknown; token?: string }[] = []
let postError: Error | null = null
let uploads = 0
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: session }) }))
vi.mock("@/components/layout/AuthModal", () => ({ default: () => <div role="dialog">Ingresá</div> }))
vi.mock("@/lib/uploadImage", () => ({
  ALLOWED_IMAGE_TYPES: ["image/jpeg"],
  MAX_IMAGE_BYTES: 1000,
  uploadImageToCloudinary: (_f: File, p: { spotId: number }) =>
    Promise.resolve({ url: "u", publicId: `rumbo/spots/${p.spotId}/${(++uploads).toString(16).padStart(16, "0")}` }),
}))
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error { status = 0 },
  api: {
    post: (url: string, body: unknown, opts: { token?: string }) => {
      if (postError) return Promise.reject(postError)
      posted.push({ url, body, token: opts?.token })
      return Promise.resolve({ data: {} })
    },
  },
}))

const { default: NoPhotos } = await import("./NoPhotos")

const props = { spotId: 7, name: "Laguna", proposal: null, isOwner: false }
const jpg = (name: string) => new File(["x"], name, { type: "image/jpeg" })

afterEach(() => { session = { id_token: "t" }; posted = []; postError = null; uploads = 0 })

describe("Lugar sin fotos", () => {
  it("lo dice e invita a sumar las primeras; sin sesión pide ingresar", () => {
    session = null
    render(<NoPhotos {...props} />)
    expect(screen.getByText("Este lugar todavía no tiene fotos. ¿Estuviste? Sumá las primeras.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "＋ Subir fotos" }))
    expect(screen.getByRole("dialog").textContent).toBe("Ingresá")
  })

  it("las sube a la carpeta del lugar, en revisión, y avisa", async () => {
    render(<NoPhotos {...props} />)
    fireEvent.click(screen.getByRole("button", { name: "＋ Subir fotos" }))
    fireEvent.change(screen.getByLabelText("Elegir fotos"), { target: { files: [jpg("a.jpg"), jpg("b.jpg")] } })
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Subir 2 fotos" })) })
    expect(posted).toEqual([{
      url: "/photos", token: "t",
      body: { target: "spot", target_id: 7, public_ids: ["rumbo/spots/7/0000000000000001", "rumbo/spots/7/0000000000000002"] },
    }])
    expect(screen.getByRole("status").textContent).toContain("Tus fotos están en revisión")
    expect(screen.queryByRole("button", { name: "＋ Subir fotos" })).toBeNull()
  })

  it("hasta 5", () => {
    render(<NoPhotos {...props} />)
    fireEvent.click(screen.getByRole("button", { name: "＋ Subir fotos" }))
    const files = ["a", "b", "c", "d", "e", "f"].map(n => jpg(`${n}.jpg`))
    fireEvent.change(screen.getByLabelText("Elegir fotos"), { target: { files } })
    expect(screen.getByText("Podés subir hasta 5 fotos.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Subir 5 fotos" })).toBeTruthy()
  })

  it("si otra persona las mandó mientras tanto, dice por qué no se pudo", async () => {
    postError = new Error("Otra persona ya mandó fotos de este lugar y están en revisión.")
    render(<NoPhotos {...props} />)
    fireEvent.click(screen.getByRole("button", { name: "＋ Subir fotos" }))
    fireEvent.change(screen.getByLabelText("Elegir fotos"), { target: { files: [jpg("a.jpg")] } })
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Subir foto" })) })
    expect(screen.getByText("Otra persona ya mandó fotos de este lugar y están en revisión.")).toBeTruthy()
  })

  it("si alguien ya mandó, no ofrece subir", () => {
    render(<NoPhotos {...props} proposal="other" />)
    expect(screen.getByText("Alguien ya mandó fotos de este lugar: están en revisión.")).toBeTruthy()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("si las mandó quien mira, le recuerda que están en revisión", () => {
    render(<NoPhotos {...props} proposal="mine" />)
    expect(screen.getByRole("status").textContent).toContain("Tus fotos están en revisión")
  })

  it("al dueño lo lleva a su panel", () => {
    render(<NoPhotos {...props} isOwner />)
    expect(screen.getByRole("link", { name: "Sumar fotos" }).getAttribute("href")).toBe("/dashboard/spots/7")
  })

  it("en la vista previa, solo el aviso", () => {
    render(<NoPhotos {...props} preview />)
    expect(screen.getByText("Todavía no tiene fotos.")).toBeTruthy()
    expect(screen.queryByRole("button")).toBeNull()
  })
})
