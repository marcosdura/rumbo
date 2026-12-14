import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import FilterDrawer from "./TrekkingFilters"
import { FilterCountContext, applyLabel } from "./FilterDrawerShell"
import { EMPTY_TREKKING_FILTERS, type TrekkingFilterState } from "@/lib/trekking-filters"

// El panel de filtros con quien lo abre, como en la búsqueda (el shell
// suelto, en FilterDrawerShell.test.tsx).
function Search({ count, onApply = () => {} }: { count?: (f: unknown) => Promise<number>; onApply?: (f: TrekkingFilterState) => void }) {
  const [open, setOpen] = useState(false)
  const [applied, setApplied] = useState(EMPTY_TREKKING_FILTERS)
  const drawer = (
    <FilterDrawer isOpen={open} onClose={() => setOpen(false)} appliedFilters={applied}
      onApply={f => { setApplied(f); onApply(f) }} />
  )
  return (
    <>
      <button onClick={() => setOpen(true)}>Filtros</button>
      {count ? <FilterCountContext.Provider value={f => count(f)}>{drawer}</FilterCountContext.Provider> : drawer}
    </>
  )
}

afterEach(() => vi.useRealTimers())

describe("Panel de filtros", () => {
  it("abre al primer toque y aplica lo elegido", () => {
    const applied: TrekkingFilterState[] = []
    render(<Search onApply={f => applied.push(f)} />)
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }))
    expect(screen.getByRole("dialog")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Fácil" }))
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }))
    expect(applied).toEqual([{ ...EMPTY_TREKKING_FILTERS, difficulties: ["fácil"] }])
  })

  it("lo tocado sin aplicar se descarta al cerrar; al abrir de nuevo, lo aplicado", () => {
    vi.useFakeTimers()
    render(<Search />)
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }))
    fireEvent.click(screen.getByRole("button", { name: "Moderado" }))
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }))
    act(() => { vi.advanceTimersByTime(400) })
    expect(screen.queryByRole("dialog")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Filtros" }))
    expect(screen.getByRole("button", { name: "Moderado" }).className).toContain("active")
    fireEvent.click(screen.getByRole("button", { name: "Difícil" }))
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }))
    act(() => { vi.advanceTimersByTime(400) })

    fireEvent.click(screen.getByRole("button", { name: "Filtros" }))
    expect(screen.getByRole("button", { name: "Moderado" }).className).toContain("active")
    expect(screen.getByRole("button", { name: "Difícil" }).className).not.toContain("active")
  })

  it("el botón dice cuántos lugares quedan con lo elegido", async () => {
    vi.useFakeTimers()
    const asked: unknown[] = []
    render(<Search count={f => { asked.push(f); return Promise.resolve((f as TrekkingFilterState).difficulties.length ? 0 : 9) }} />)
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }))
    await act(async () => { vi.advanceTimersByTime(300) })
    expect(screen.getByRole("button", { name: "Ver 9 lugares" })).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Difícil" }))
    // Mientras no se sabe, no muestra el número viejo.
    expect(screen.getByRole("button", { name: "Aplicar filtros" })).toBeTruthy()
    await act(async () => { vi.advanceTimersByTime(300) })
    expect(screen.getByRole("button", { name: "Ningún lugar coincide" })).toBeTruthy()
    expect(asked).toHaveLength(2)
  })
})

it("cómo se lee el botón", () => {
  expect([null, 0, 1, 12].map(applyLabel)).toEqual(["Aplicar filtros", "Ningún lugar coincide", "Ver 1 lugar", "Ver 12 lugares"])
})
