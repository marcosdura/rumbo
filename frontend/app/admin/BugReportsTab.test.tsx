import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"

// Los problemas de la página que avisó la gente, en el panel del admin.
const report = (id: number, extra = {}) => ({
  id, description: `Problema ${id}`, page: "/search?activity=Trekking",
  user_agent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36",
  reporter_email: null, status: "open", resolution: null, created_at: "2026-12-14T12:00:00Z", resolved_at: null, ...extra,
})
let lists = { open: [report(1, { reporter_email: "ana@x.com" })], resolved: [] as unknown[] }
let posted: { url: string; body: unknown }[] = []
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error { status = 0 },
  api: {
    get: () => Promise.resolve({ data: lists }),
    post: (url: string, body: unknown) => {
      posted.push({ url, body })
      return Promise.resolve({ data: { ...report(1, { reporter_email: "ana@x.com" }), status: "resolved", resolution: "Ya anda" } })
    },
  },
}))

const { default: BugReportsTab, deviceLabel } = await import("./BugReportsTab")

afterEach(() => { posted = []; lists = { open: [report(1, { reporter_email: "ana@x.com" })], resolved: [] } })

describe("Problemas de la página", () => {
  it("muestra qué pasó, dónde y con qué, y se marca resuelto con una nota", async () => {
    render(<BugReportsTab token="t" />)
    expect(await screen.findByText("Problema 1")).toBeTruthy()
    expect(screen.getByRole("link", { name: "/search?activity=Trekking" }).getAttribute("href")).toBe("/search?activity=Trekking")
    expect(screen.getByText("Chrome en Android")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "✓ Resuelto" }))
    expect(screen.getByText("Quien lo avisó recibe una notificación.")).toBeTruthy()
    fireEvent.change(screen.getByLabelText("Nota (opcional)"), { target: { value: "Ya anda" } })
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Marcar resuelto" })) })
    expect(posted).toEqual([{ url: "/admin/bug-reports/1/resolve", body: { resolution: "Ya anda" } }])
    expect(screen.getByText("No hay problemas abiertos. 🎉")).toBeTruthy()
    expect(screen.getByText("Resueltos hace poco")).toBeTruthy()
  })
})

it("el navegador, en corto", () => {
  expect(deviceLabel(null)).toBe("Navegador desconocido")
  expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1")).toBe("Safari en iPhone/iPad")
  expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0")).toBe("Edge en Windows")
})
