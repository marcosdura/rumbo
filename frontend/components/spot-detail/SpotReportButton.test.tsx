import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"

// "Sugerir un cambio o avisar un error": elegir qué y marcar los datos de una lista.
class FakeApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
let session: { id_token: string } | null = { id_token: "t" }
let posts: { url: string; body: Record<string, unknown> }[] = []
let postError: Error | null = null
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: session }), getSession: () => Promise.resolve(session) }))
vi.mock("@/components/layout/AuthModal", () => ({ default: () => <p>Pantalla de login</p> }))
const { default: SpotReportModal } = await import("./SpotReportModal")
vi.mock("next/dynamic", () => ({ default: () => SpotReportModal }))
vi.mock("@/lib/api", () => ({
  ApiError: FakeApiError,
  api: {
    get: () => Promise.resolve({ data: [
      { value: "suggest_change", label: "Sugerir un cambio" }, { value: "false_info", label: "Información falsa o engañosa" },
      { value: "closed", label: "El lugar ya no existe o cerró" }, { value: "other", label: "Otro" },
    ] }),
    post: (url: string, body: Record<string, unknown>) => {
      if (postError) return Promise.reject(postError)
      posts.push({ url, body })
      return Promise.resolve({ data: { ok: true } })
    },
  },
}))
const { default: SpotReportButton } = await import("./SpotReportButton")

const spot = {
  id: 7, category: { name: "Camping" }, categories: [{ name: "Camping" }, { name: "Motorhome" }], price: 500,
  amenities: [{ name: "Ducha" }], motorhome_detail: {},
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }))
const choose = (option: RegExp) => {
  render(<SpotReportButton spot={spot} />)
  click(/Sugerir un cambio o avisar un error/)
  click(option)
}
const send = async (name: string | RegExp) => { await act(async () => { click(name) }) }

afterEach(() => { session = { id_token: "t" }; posts = []; postError = null })

describe("Falta un dato", () => {
  it("se marcan de la lista, por tipo, y se completa el valor si se sabe", async () => {
    choose(/Falta un dato/)
    // Abre con el tipo principal; los otros se despliegan.
    expect(screen.queryByRole("button", { name: "Ducha" })).toBeNull()
    click("WiFi")
    expect(screen.getByRole("button", { name: /Camping · 1/ })).toBeTruthy()
    expect(screen.queryByRole("region", { name: "General" })).toBeNull()
    click(/General/)
    click("WhatsApp")
    fireEvent.change(screen.getByLabelText(/WhatsApp: ¿cuál es\?/), { target: { value: " 099 123 456 " } })
    click("Mascotas")
    click("Acepta mascotas")
    fireEvent.change(screen.getByLabelText(/¿No está en la lista\?/), { target: { value: "Tiene canoas" } })
    await send("Enviar (3)")
    expect(posts).toEqual([{ url: "/reports", body: {
      target_kind: "spot", target_id: 7, reason: "missing_info", comment: "Tiene canoas",
      items: [
        { key: "amenity:WiFi", group: "Camping", label: "WiFi", current: null, value: null },
        { key: "whatsapp", group: "General", label: "WhatsApp", current: null, value: "099 123 456" },
        { key: "pets_allowed", group: "General", label: "Mascotas", current: null, value: "Acepta mascotas" },
      ],
    } }])
    expect(screen.getByRole("status").textContent).toBe("Lo vamos a revisar.")
    click("Avisar otra cosa")
    expect(screen.getByText("¿Qué nos querés contar?")).toBeTruthy()
  })

  it("sin marcar ni escribir nada no se manda; lo marcado se puede desmarcar", async () => {
    choose(/Falta un dato/)
    click("WiFi")
    click("WiFi")
    await send("Enviar")
    expect(screen.getByText("Marcá al menos un dato, o escribilo abajo.")).toBeTruthy()
    expect(posts).toEqual([])
  })
})

describe("Un dato está mal", () => {
  it("muestra solo lo que figura y pregunta cuál es el correcto", async () => {
    choose(/Un dato está mal/)
    expect(screen.queryByRole("button", { name: "WiFi" })).toBeNull()
    // De motorhome no figura nada: no aparece.
    expect(screen.queryByRole("button", { name: /Motorhome/ })).toBeNull()
    click("Ducha")
    click(/General/)
    click("Precio: $500 / noche")
    fireEvent.change(screen.getByLabelText(/Precio: ¿cuál es el correcto\?/), { target: { value: "$700" } })
    await send("Enviar (2)")
    expect(posts[0].body).toMatchObject({ reason: "wrong_info", items: [
      { key: "amenity:Ducha", current: null, value: null },
      { key: "price", current: "$500 / noche", value: "$700" },
    ] })
  })

  it("si ya lo avisó, lo dice", async () => {
    postError = new FakeApiError(409, "Ya nos avisaste de esto en este lugar: lo estamos revisando.")
    choose(/Un dato está mal/)
    click("Ducha")
    await send("Enviar (1)")
    expect(screen.getByText("Ya nos avisaste de esto en este lugar: lo estamos revisando.")).toBeTruthy()
  })
})

describe("Otros problemas", () => {
  it("del lugar: los motivos, sin los de datos", async () => {
    choose(/otro problema con el lugar/)
    fireEvent.click(await screen.findByLabelText("El lugar ya no existe o cerró"))
    expect(screen.queryByLabelText("Información falsa o engañosa")).toBeNull()
    await send("Enviar")
    expect(posts[0].body).toEqual({ target_kind: "spot", target_id: 7, reason: "closed", comment: null })
  })

  it("de la página: abre el reporte de problemas, también sin cuenta", async () => {
    session = null
    choose(/La página no funciona bien/)
    fireEvent.change(screen.getByLabelText("¿Qué pasó?"), { target: { value: "No carga el mapa del lugar" } })
    await send("Enviar")
    expect(posts[0].url).toBe("/bug-reports")
  })

  it("para avisar de un dato hay que entrar", () => {
    session = null
    choose(/Falta un dato/)
    expect(screen.getByText("Pantalla de login")).toBeTruthy()
  })
})
