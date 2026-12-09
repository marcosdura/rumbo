import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"
import ActivityPills from "./ActivityPills"

const NAMES = ["🏕️ Camping", "🛖 Glamping", "🥾 Trekking", "🧗 Escalada", "🏄 Surf", "🛶 Kayak", "🚐 Motorhome"]
const PILL = 100 // cada pill (con su espacio), en px

// jsdom no mide nada: una fila de 300px donde cada pill ocupa PILL.
function fakeLayout(width: number) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.tagName === "UL" ? width : 0
  })
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.tagName === "UL" ? this.children.length * PILL : 0
  })
  vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
    return this.parentElement ? Array.from(this.parentElement.children).indexOf(this) * PILL : 0
  })
}

afterEach(() => vi.restoreAllMocks())

describe("Accesos por actividad en la home", () => {
  it("una pill por actividad, a su página", () => {
    render(<ActivityPills />)
    const nav = screen.getByRole("navigation", { name: "Explorar por actividad" })
    const links = within(nav).getAllByRole("link")
    expect(links.map(a => a.textContent?.trim())).toEqual(NAMES)
    expect(links[0].getAttribute("href")).toBe("/lugares/camping")
  })

  it("si entran todas, una sola tanda", () => {
    fakeLayout(2000)
    const { container } = render(<ActivityPills />)
    expect(container.querySelectorAll("li")).toHaveLength(NAMES.length)
  })

  it("si no entran, la fila no tiene fin: arranca en la del medio y salta al llegar a un borde", () => {
    fakeLayout(300)
    const { container } = render(<ActivityPills />)
    const ul = container.querySelector("ul")!
    expect(container.querySelectorAll("li")).toHaveLength(NAMES.length * 3)
    // Para el lector de pantalla y el teclado, una sola tanda.
    expect(within(ul).getAllByRole("link").map(a => a.textContent?.trim())).toEqual(NAMES)
    expect(container.querySelectorAll('a[tabindex="-1"]')).toHaveLength(NAMES.length * 2)

    const w = NAMES.length * PILL
    expect(ul.scrollLeft).toBe(w)
    // Hacia la izquierda, cerca del borde: vuelve a la tanda del medio.
    ul.scrollLeft = 100
    fireEvent.scroll(ul)
    expect(ul.scrollLeft).toBe(100 + w)
    // Hacia la derecha, lo mismo.
    ul.scrollLeft = w * 2 - 50
    fireEvent.scroll(ul)
    expect(ul.scrollLeft).toBe(w - 50)
  })
})
