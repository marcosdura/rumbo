import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"

// Lo que avisaron que está mal, en el panel del dueño.
let reports: unknown[] = []
let posted: string[] = []
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error { status = 0 },
  api: {
    get: () => Promise.resolve({ data: reports }),
    post: (url: string) => { posted.push(url); return Promise.resolve({ data: { ok: true } }) },
  },
}))

const { default: ErrorReportsBanner } = await import("./ErrorReportsBanner")

afterEach(() => { reports = []; posted = [] })

describe("Avisos de errores en el panel del dueño", () => {
  it("sin avisos, nada", async () => {
    const { container } = render(<ErrorReportsBanner spotId={7} token="t" />)
    await act(async () => {})
    expect(container.innerHTML).toBe("")
  })

  it("los muestra y, corregido, se marca y sale de la lista", async () => {
    reports = [
      { id: 1, reason: "closed", reason_label: "El lugar ya no existe o cerró", comment: "Cerró en 2025", created_at: null },
      { id: 2, reason: "false_info", reason_label: "Información falsa o engañosa", comment: null, created_at: null },
    ]
    render(<ErrorReportsBanner spotId={7} token="t" />)
    expect(await screen.findByText("⚑ Avisaron 2 errores en tu lugar")).toBeTruthy()
    expect(screen.getByText(/«Cerró en 2025»/)).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "✓ Ya lo corregí" })[0]) })
    expect(posted).toEqual(["/spots/7/error-reports/1/fixed"])
    expect(screen.getByText("⚑ Avisaron un error en tu lugar")).toBeTruthy()
    expect(screen.queryByText(/Cerró en 2025/)).toBeNull()
  })
  it("los datos marcados en la lista, uno por uno; que falte algo no es un error", async () => {
    reports = [{ id: 3, reason: "missing_info", reason_label: "Falta un dato", comment: null, created_at: null, items: [
      { key: "amenity:Ducha", group: "Camping", label: "Ducha" }, { key: "price", group: "General", label: "Precio", value: "$700" },
    ] }]
    render(<ErrorReportsBanner spotId={7} token="t" />)
    expect(await screen.findByText("⚑ Sugirieron un cambio en tu lugar")).toBeTruthy()
    expect(screen.getByText("Ducha")).toBeTruthy()
    expect(screen.getByText("Precio: $700")).toBeTruthy()
    expect(screen.getByRole("button", { name: "✓ Ya lo cambié" })).toBeTruthy()
  })
})
