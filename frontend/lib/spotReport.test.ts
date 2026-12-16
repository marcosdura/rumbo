import { describe, expect, it } from "vitest"
import { groupsFor, itemText, reportGroups, shownLabel, type ReportSpot } from "./spotReport"

const camping: ReportSpot = {
  category: { name: "Camping" }, categories: [{ name: "Motorhome" }, { name: "Camping" }],
  price: 500, pets_allowed: false, cell_signal: null, whatsapp: "", email: "a@b.uy", is_public: true,
  amenities: [{ name: "Ducha" }, { name: "Cancha de bochas" }, { name: "Acepta mascotas" }],
  motorhome_detail: { has_water: true, has_electricity: false, surface_type: "cesped" },
}
const labels = (reason: "missing_info" | "wrong_info", spot: ReportSpot, id: string) =>
  groupsFor(reason, spot).find(g => g.id === id)?.fields.map(f => f.label) ?? []

describe("Los datos para avisar", () => {
  it("un grupo por tipo del lugar, el principal primero, y General al final", () => {
    expect(reportGroups(camping).map(g => g.label)).toEqual(["Camping", "Motorhome", "General"])
    expect(reportGroups({ category: { name: "Escalada" } }).map(g => g.label)).toEqual(["General"])
  })

  it("falta lo que no figura; puede estar mal lo que figura", () => {
    expect(labels("missing_info", camping, "camping")).toContain("WiFi")
    expect(labels("missing_info", camping, "camping")).not.toContain("Ducha")
    // También un servicio que no está en la lista; "Acepta mascotas" va en General.
    expect(labels("wrong_info", camping, "camping")).toEqual(["Ducha", "Cancha de bochas"])
    expect(labels("missing_info", camping, "motorhome")).toEqual(["Electricidad", "Descarga de aguas (dump station)", "Capacidad", "Estadía máxima"])
    expect(labels("wrong_info", camping, "motorhome")).toEqual(["Agua", "Superficie"])
    expect(labels("missing_info", camping, "general")).toEqual(["WhatsApp", "Instagram", "Reserva", "Señal de celular", "Transporte público", "Ubicación en el mapa", "Descripción"])
  })

  it("dice lo que figura hoy", () => {
    const general = groupsFor("wrong_info", camping).find(g => g.id === "general")!
    expect(general.fields.map(f => [f.label, f.current])).toEqual([
      ["Precio", "$500 / noche"], ["Temporada", "Todo el año"], ["Email", "a@b.uy"], ["Mascotas", "No acepta mascotas"], ["Acceso", "Acceso público"],
    ])
  })

  it("el precio solo donde es del lugar", () => {
    expect(labels("missing_info", { category: { name: "Trekking" } }, "general")).not.toContain("Precio")
    expect(labels("missing_info", { category: { name: "Motorhome" } }, "general")).toContain("Precio")
  })

  it("trekking: lo que se sabe que no hay también figura", () => {
    const spot: ReportSpot = { category: { name: "Trekking" }, trekking_detail: { bathrooms: false, parking: true, shelter: null } }
    const fields = groupsFor("wrong_info", spot)[0].fields
    expect(fields.map(f => [f.label, f.current])).toEqual([["Baños", "No"], ["Estacionamiento", null]])
    expect(labels("missing_info", spot, "trekking")).toContain("Refugio")
  })

  it("glamping: sus servicios y lo de todos sus alojamientos", () => {
    const spot: ReportSpot = {
      category: { name: "Glamping" }, glamping_amenities: { wifi: true, heating: false },
      glamping_detail: [{ capacity: 2, price_per_night: 3000 }, { capacity: 4, price_per_night: 3000 }],
    }
    const wrong = groupsFor("wrong_info", spot)[0]
    expect(wrong.fields.map(f => [f.label, f.current])).toEqual([["Capacidad", "2 personas / 4 personas"], ["Precio por noche", "$3.000"], ["WiFi", null]])
    expect(labels("missing_info", spot, "glamping")).toContain("Calefacción")
  })

  it("una escuela o un servicio de kayak, con lo suyo; una playa, solo lo general", () => {
    const kayak: ReportSpot = { category: { name: "Kayak" }, kayak_service_detail: {
      water_type: "rio", difficulty: null, duration: null, kayak_type: null, rental_available: null, includes_guide: true, includes_life_jacket: null, price_note: null, operates_at: null,
    } }
    expect(labels("wrong_info", kayak, "kayak")).toEqual(["Tipo de agua", "Guía"])
    expect(labels("missing_info", kayak, "kayak")).toContain("Chaleco salvavidas")
    expect(reportGroups({ category: { name: "Surf" } }).map(g => g.id)).toEqual(["general"])
  })

  it("cada dato en palabras", () => {
    const price = { key: "price", group: "General", label: "Precio", current: "$500", value: "$700" }
    expect(itemText("missing_info", { ...price, current: null })).toBe("Precio: $700")
    expect(itemText("wrong_info", price)).toBe("Precio: figura «$500», sería «$700»")
    expect(itemText("wrong_info", { key: "a", group: "Camping", label: "Ducha" })).toBe("Ducha (no hay)")
    const spot: ReportSpot = { category: { name: "Trekking" }, description: "Linda", pets_allowed: false }
    const fields = groupsFor("wrong_info", spot).find(g => g.id === "general")!.fields
    expect(fields.map(shownLabel)).toEqual(["Temporada: Todo el año", "No acepta mascotas", "Descripción"])
    expect(itemText("wrong_info", { ...fields[2], group: "General" })).toBe("Descripción: está mal")
  })
})
