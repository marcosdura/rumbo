import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"

// "Reportar un problema": con o sin cuenta, y la página va sola.
let session: { id_token: string } | null = null
let posted: { url: string; body: Record<string, unknown>; token?: string }[] = []
let postError: Error | null = null
vi.mock("next-auth/react", () => ({ getSession: () => Promise.resolve(session) }))
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error { status = 0 },
  api: {
    post: (url: string, body: Record<string, unknown>, opts: { token?: string }) => {
      if (postError) return Promise.reject(postError)
      posted.push({ url, body, token: opts?.token })
      return Promise.resolve({ data: { ok: true } })
    },
  },
}))

const { default: BugReportButton } = await import("./BugReportButton")

afterEach(() => { session = null; posted = []; postError = null; window.history.replaceState(null, "", "/") })

function openAndWrite(text: string) {
  fireEvent.click(screen.getByRole("button", { name: "🐞 Reportar un problema" }))
  fireEvent.change(screen.getByLabelText("¿Qué pasó?"), { target: { value: text } })
}

describe("Reportar un problema", () => {
  it("sin cuenta: manda lo escrito, la página y el navegador", async () => {
    window.history.replaceState(null, "", "/search?activity=Trekking")
    render(<BugReportButton />)
    openAndWrite("  Toqué Filtros y no se abrió nada  ")
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enviar" })) })
    expect(posted).toEqual([{ url: "/bug-reports", token: undefined, body: {
      description: "Toqué Filtros y no se abrió nada", page: "/search?activity=Trekking", user_agent: navigator.userAgent,
    } }])
    expect(screen.getByRole("status").textContent).toBe("Lo vamos a revisar.")
  })

  it("con cuenta: va con su sesión y le dice que se va a enterar", async () => {
    session = { id_token: "t" }
    render(<BugReportButton />)
    openAndWrite("La foto del lugar no carga")
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enviar" })) })
    expect(posted[0].token).toBe("t")
    expect(screen.getByRole("status").textContent).toContain("te avisamos por acá")
  })

  it("con muy poco texto pide más, sin mandar nada", async () => {
    render(<BugReportButton />)
    openAndWrite("no anda")
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enviar" })) })
    expect(posted).toEqual([])
    expect(screen.getByText("Contanos un poco más qué pasó, así lo podemos encontrar.")).toBeTruthy()
  })

  it("si falla, lo dice y se puede volver a intentar", async () => {
    postError = new Error("x")
    render(<BugReportButton />)
    openAndWrite("La búsqueda queda en blanco")
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enviar" })) })
    expect(screen.getByText("No se pudo enviar. Intentá de nuevo.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Enviar" })).toBeTruthy()
  })
})
