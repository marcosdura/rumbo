import { describe, expect, it } from "vitest"
import { placeRowsFromMatrix } from "./placeImport"

describe("leer la planilla de lugares", () => {
  it("toma los encabezados como vengan escritos y deja los nombres de campo del backend", () => {
    const { rows, error } = placeRowsFromMatrix([
      [],
      ["NOMBRE", "Categoria", "Depto", "Latitud", "Longitud", "Señal", "Columna rara", "Servicios"],
      ["Camping del Arroyo", "Camping", "Rocha", -34.48, -54.33, "sí", "x", "Baños, Ducha"],
      ["", "", "", "", "", "", ""],
      ["Sendero", "Trekking", "Lavalleja", "", "", "", ""],
    ])
    expect(error).toBeUndefined()
    expect(rows).toEqual([
      { line: 3, raw: { name: "Camping del Arroyo", category: "Camping", department: "Rocha", lat: -34.48, lng: -54.33, cell_signal: "sí", amenities: "Baños, Ducha" } },
      { line: 5, raw: { name: "Sendero", category: "Trekking", department: "Lavalleja" } },
    ])
  })

  it("sin las columnas obligatorias, avisa", () => {
    expect(placeRowsFromMatrix([["Nombre", "Departamento"], ["X", "Rocha"]]).error).toMatch(/Faltan columnas obligatorias/)
    expect(placeRowsFromMatrix([]).error).toBe("La planilla está vacía.")
    expect(placeRowsFromMatrix([["Nombre", "Categoría", "Departamento"]]).error).toMatch(/solo encabezados/)
  })

  it("hasta 500 por vez", () => {
    const body = Array.from({ length: 501 }, (_, i) => [`L${i}`, "Camping", "Rocha"])
    expect(placeRowsFromMatrix([["Nombre", "Categoría", "Departamento"], ...body]).error).toMatch(/máximo por vez es 500/)
  })
})
