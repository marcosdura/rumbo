import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"
import type { PlaceImportResponse } from "@/lib/placeImport"

const calls: { body: { rows: unknown[]; publish: boolean; dry_run: boolean } }[] = []
let answer = (dryRun: boolean): PlaceImportResponse => ({
  counts: { nuevo: 1, existe: 1, error: 0 },
  created: dryRun ? 0 : 1,
  rows: [
    { row: 0, name: "Camping del Arroyo", status: "nuevo", errors: [], category: "Camping", department: "Rocha" },
    { row: 1, name: "Cerro Arequita", status: "existe", errors: [], category: "Trekking", department: "Lavalleja" },
  ],
})
vi.mock("@/lib/api", async () => {
  const real = await vi.importActual<typeof import("@/lib/api")>("@/lib/api")
  return {
    ...real,
    api: { post: async (_p: string, body: { rows: unknown[]; publish: boolean; dry_run: boolean }) => { calls.push({ body }); return { data: answer(body.dry_run) } } },
  }
})

const { default: ImportPlacesTab } = await import("./ImportPlacesTab")

const csv = "Nombre,Categoría,Departamento\nCamping del Arroyo,Camping,Rocha\nCerro Arequita,Trekking,Lavalleja\n"
const upload = async () => {
  const file = new File([csv], "lugares.csv", { type: "text/csv" })
  await act(async () => { fireEvent.change(screen.getByLabelText("Subir planilla de lugares"), { target: { files: [file] } }) })
}

afterEach(() => { calls.length = 0 })

describe("Importar lugares", () => {
  it("revisa la planilla sin guardar, muestra cada fila e importa solo los nuevos", async () => {
    const onImported = vi.fn()
    render(<ImportPlacesTab token="tok" onImported={onImported} />)
    await upload()
    expect(calls[0].body.dry_run).toBe(true)
    expect(calls[0].body.rows).toEqual([
      { name: "Camping del Arroyo", category: "Camping", department: "Rocha" },
      { name: "Cerro Arequita", category: "Trekking", department: "Lavalleja" },
    ])
    expect(screen.getByText("2 lugares: 1 nuevos, 1 ya existen")).toBeTruthy()
    expect(screen.getByText("Ya existe: se saltea")).toBeTruthy()

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Importar 1 lugar" })) })
    expect(calls[1].body).toMatchObject({ dry_run: false, publish: false })
    expect(screen.getByRole("status").textContent).toContain("1 lugar nuevo, en «Lugares nuevos» para revisar. 1 ya existía y no se tocó.")
    expect(onImported).toHaveBeenCalled()
  })

  it("con errores no deja importar", async () => {
    answer = (): PlaceImportResponse => ({
      counts: { nuevo: 0, existe: 0, error: 1 }, created: 0,
      rows: [{ row: 0, name: "X", status: "error", errors: ["Falta el departamento"], category: null, department: null }],
    })
    render(<ImportPlacesTab token="tok" />)
    await upload()
    expect(screen.getByText("Falta el departamento")).toBeTruthy()
    expect((screen.getByRole("button", { name: "Corregí los errores para importar" }) as HTMLButtonElement).disabled).toBe(true)
  })
})
