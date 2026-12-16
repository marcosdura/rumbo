import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"

// Sumar fotos a un lugar sin dueño: sin fotos, un recuadro donde iría la
// galería; con fotos, una fila debajo.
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

const { default: CommunityPhotos } = await import("./CommunityPhotos")

const props = { spotId: 7, name: "Laguna", photoCount: 0, openToPhotos: true, proposal: null, slots: null, isOwner: false }
const jpg = (name: string) => new File(["x"], name, { type: "image/jpeg" })
const files = (n: number) => Array.from({ length: n }, (_, i) => jpg(`${i}.jpg`))

afterEach(() => { session = { id_token: "t" }; posted = []; postError = null; uploads = 0 })

describe("Lugar sin dueño y sin fotos", () => {
  it("lo dice e invita a sumar las primeras; sin sesión pide ingresar", () => {
    session = null
    render(<CommunityPhotos {...props} />)
    expect(screen.getByText("Este lugar todavía no tiene fotos. ¿Estuviste? Sumá las primeras.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "＋ Subir fotos" }))
    expect(screen.getByRole("dialog").textContent).toBe("Ingresá")
  })

  it("las sube a la carpeta del lugar, en revisión, y avisa", async () => {
    render(<CommunityPhotos {...props} />)
    fireEvent.click(screen.getByRole("button", { name: "＋ Subir fotos" }))
    fireEvent.change(screen.getByLabelText("Elegir fotos"), { target: { files: files(2) } })
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Subir 2 fotos" })) })
    expect(posted).toEqual([{
      url: "/photos", token: "t",
      body: { target: "spot", target_id: 7, public_ids: ["rumbo/spots/7/0000000000000001", "rumbo/spots/7/0000000000000002"] },
    }])
    expect(screen.getByRole("status").textContent).toContain("Tus fotos están en revisión")
    expect(screen.queryByRole("button", { name: "＋ Subir fotos" })).toBeNull()
  })

  it("si otra persona mandó mientras tanto, dice por qué no se pudo", async () => {
    postError = new Error("Otra persona ya mandó fotos de este lugar y están en revisión.")
    render(<CommunityPhotos {...props} />)
    fireEvent.click(screen.getByRole("button", { name: "＋ Subir fotos" }))
    fireEvent.change(screen.getByLabelText("Elegir fotos"), { target: { files: files(1) } })
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Subir foto" })) })
    expect(screen.getByText("Otra persona ya mandó fotos de este lugar y están en revisión.")).toBeTruthy()
  })

  it("si alguien ya mandó, no ofrece subir; si fue quien mira, se lo recuerda", () => {
    const { rerender } = render(<CommunityPhotos {...props} proposal="other" />)
    expect(screen.getByText("Alguien ya mandó fotos de este lugar: están en revisión.")).toBeTruthy()
    expect(screen.queryByRole("button")).toBeNull()
    rerender(<CommunityPhotos {...props} proposal="mine" />)
    expect(screen.getByRole("status").textContent).toContain("Tus fotos están en revisión")
  })
})

describe("Lugar sin dueño con fotos", () => {
  it("debajo de la galería, sumar fotos hasta completar 10", () => {
    render(<CommunityPhotos {...props} photoCount={7} slots={3} />)
    fireEvent.click(screen.getByRole("button", { name: "＋ Sumar fotos" }))
    expect(screen.getByText(/Podés subir hasta 3 fotos del lugar/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText("Elegir fotos"), { target: { files: files(5) } })
    expect(screen.getByText("Podés subir hasta 3 fotos.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Subir 3 fotos" })).toBeTruthy()
  })

  it("mientras no se sabe cuántas entran, cuenta con las publicadas", () => {
    render(<CommunityPhotos {...props} photoCount={9} />)
    fireEvent.click(screen.getByRole("button", { name: "＋ Sumar fotos" }))
    expect(screen.getByText(/Podés subir hasta 1 foto del lugar/)).toBeTruthy()
  })

  it("si las que esperan son de quien mira, no lo repite (ya lo dice el aviso de arriba)", () => {
    const { container } = render(<CommunityPhotos {...props} photoCount={2} proposal="mine" />)
    expect(container.innerHTML).toBe("")
  })

  it("con las 10 (contando las en revisión), nada", () => {
    const { container } = render(<CommunityPhotos {...props} photoCount={8} slots={0} />)
    expect(container.innerHTML).toBe("")
  })
})

describe("Lugar con dueño", () => {
  it("nadie más le suma fotos", () => {
    const { container } = render(<CommunityPhotos {...props} photoCount={3} openToPhotos={false} />)
    expect(container.innerHTML).toBe("")
  })

  it("al dueño de un lugar sin fotos lo lleva a su panel", () => {
    render(<CommunityPhotos {...props} openToPhotos={false} isOwner />)
    expect(screen.getByRole("link", { name: "Sumar fotos" }).getAttribute("href")).toBe("/dashboard/spots/7")
  })

  it("al dueño con fotos no le muestra nada (las maneja desde su panel)", () => {
    const { container } = render(<CommunityPhotos {...props} photoCount={2} openToPhotos={false} isOwner />)
    expect(container.innerHTML).toBe("")
  })
})

describe("El admin en un lugar suyo (sin dueño)", () => {
  it("suma fotos igual que todos, pero se publican en el momento", async () => {
    let published = 0
    render(<CommunityPhotos {...props} photoCount={2} isOwner isAdmin proposal="other" slots={5} onPublished={() => { published++ }} />)
    fireEvent.click(screen.getByRole("button", { name: "＋ Sumar fotos" }))
    expect(screen.getByText(/Se publican en el momento/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText("Elegir fotos"), { target: { files: files(1) } })
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Subir foto" })) })
    expect(posted).toHaveLength(1)
    expect(screen.getByRole("status").textContent).toContain("ya están publicadas")
    expect(published).toBe(1)
  })
})

describe("La zona gris al lado de la única foto", () => {
  const tile = { ...props, photoCount: 1, variant: "tile" as const }

  it("sin dueño, abre el mismo formulario y después avisa que están en revisión", async () => {
    render(<CommunityPhotos {...tile} />)
    fireEvent.click(screen.getByRole("button", { name: "Agregar fotos" }))
    fireEvent.change(screen.getByLabelText("Elegir fotos"), { target: { files: files(1) } })
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Subir foto" })) })
    expect(posted).toHaveLength(1)
    expect(screen.getByRole("status").textContent).toContain("en revisión")
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("al dueño lo lleva a su panel", () => {
    render(<CommunityPhotos {...tile} openToPhotos={false} isOwner />)
    expect(screen.getByRole("link", { name: "Agregar fotos" }).getAttribute("href")).toBe("/dashboard/spots/7")
  })

  it("si quien mira no puede sumar, ocupa el lugar sin el +", () => {
    const { rerender } = render(<CommunityPhotos {...tile} openToPhotos={false} />)
    expect(screen.getByText("Por ahora hay una sola foto.")).toBeTruthy()
    rerender(<CommunityPhotos {...tile} proposal="other" />)
    expect(screen.getByText("Hay más fotos en revisión.")).toBeTruthy()
    rerender(<CommunityPhotos {...tile} preview />)
    expect(screen.queryByRole("button")).toBeNull()
  })
})

it("en la vista previa, solo el aviso de que no tiene", () => {
  render(<CommunityPhotos {...props} preview />)
  expect(screen.getByText("Todavía no tiene fotos.")).toBeTruthy()
  expect(screen.queryByRole("button")).toBeNull()
})
