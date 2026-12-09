import { describe, expect, it } from "vitest"
import { render, screen, within } from "@testing-library/react"
import ActivityPills from "./ActivityPills"

describe("Accesos por actividad en la home", () => {
  it("una pill por actividad, a su página", () => {
    render(<ActivityPills />)
    const nav = screen.getByRole("navigation", { name: "Explorar por actividad" })
    const links = within(nav).getAllByRole("link")
    expect(links.map(a => a.textContent?.trim())).toEqual(["🏕️ Camping", "🛖 Glamping", "🥾 Trekking", "🧗 Escalada", "🏄 Surf", "🛶 Kayak", "🚐 Motorhome"])
    expect(links[0].getAttribute("href")).toBe("/lugares/camping")
  })
})
