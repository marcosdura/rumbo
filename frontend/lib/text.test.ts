import { describe, expect, it } from "vitest"
import { escapeHtml, fold, stripAccents } from "./text"

describe("texto", () => {
  it("compara sin tildes, mayúsculas ni espacios de más", () => {
    expect(fold("  Cerro   ARÉQUITA ")).toBe("cerro arequita")
    expect(fold("Paysandú") === fold("paysandu")).toBe(true)
    expect(stripAccents("Río Negro")).toBe("Rio Negro")
  })

  it("escapa lo que va adentro de HTML", () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe("&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;")
    expect(escapeHtml(null)).toBe("")
  })
})
