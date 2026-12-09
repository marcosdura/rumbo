import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

let session: { user: { name: string; email: string; image: null } } | null = null
let loading = false
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: session, status: loading ? "loading" : session ? "authenticated" : "unauthenticated" }),
  signOut: () => {},
}))
let pathname = "/spots"
vi.mock("next/navigation", () => ({ usePathname: () => pathname }))
vi.mock("@/components/spots/SearchBar", () => ({ default: () => null }))
vi.mock("@/components/layout/AuthModal", () => ({ default: () => null }))
vi.mock("@/components/layout/NotificationBell", () => ({ default: () => <span>campanita</span> }))
// next/image necesita el loader de Next; para el test alcanza un <img>.
vi.mock("next/image", () => ({ default: (props: { alt: string }) => <img alt={props.alt} /> }))

const { default: Navbar } = await import("./Navbar")

describe("Navbar", () => {
  it("ofrece Agregar lugar sin sesión (en el botón y en el menú)", () => {
    session = null
    render(<Navbar />)
    fireEvent.click(screen.getByRole("button", { name: "Menú" }))
    const links = screen.getAllByRole("link", { name: /Agregar lugar/ })
    expect(links).toHaveLength(2)
    links.forEach(link => expect(link.getAttribute("href")).toBe("/agregar-lugar"))
  })

  it("y también con sesión", () => {
    session = { user: { name: "Ana", email: "ana@test.com", image: null } }
    render(<Navbar />)
    fireEvent.click(screen.getByRole("button", { name: "Menú" }))
    expect(screen.getAllByRole("link", { name: /Agregar lugar/ })).toHaveLength(2)
  })

  it("la campanita solo aparece con sesión", () => {
    session = null
    const { unmount } = render(<Navbar />)
    expect(screen.queryByText("campanita")).toBeNull()
    unmount()
    session = { user: { name: "Ana", email: "ana@test.com", image: null }, id_token: "t" } as never
    render(<Navbar />)
    expect(screen.getByText("campanita")).toBeTruthy()
  })

  it("al cambiar de página se cierra el menú", () => {
    session = null
    pathname = "/spots"
    const { container, rerender } = render(<Navbar />)
    fireEvent.click(screen.getByRole("button", { name: "Menú" }))
    expect(container.querySelector(".dropdown-menu.is-open")).toBeTruthy()
    pathname = "/favorites"
    rerender(<Navbar />)
    expect(container.querySelector(".dropdown-menu.is-open")).toBeNull()
    expect(container.querySelector(".dropdown-menu.is-closed")).toBeTruthy()
    pathname = "/spots"
  })

  it("mientras carga la sesión no muestra 'Iniciar sesión' (para no parpadear): reserva el lugar del avatar", () => {
    session = null
    loading = true
    const { container } = render(<Navbar />)
    expect(screen.queryByRole("button", { name: "Iniciar sesión" })).toBeNull()
    expect(screen.queryByRole("link", { name: "Mi perfil" })).toBeNull()
    expect(container.querySelector(".nav-session-slot")).toBeTruthy()
    loading = false
  })

  it("menú cerrado: fuera del teclado y de los lectores de pantalla; el botón dice si está abierto", () => {
    session = null
    render(<Navbar />)
    const button = screen.getByRole("button", { name: "Menú" })
    expect(button.getAttribute("aria-expanded")).toBe("false")
    expect(screen.queryByRole("link", { name: /Inicio/ })).toBeNull()
    fireEvent.click(button)
    expect(button.getAttribute("aria-expanded")).toBe("true")
    expect(screen.getByRole("link", { name: /Inicio/ })).toBeTruthy()
  })

  it("Escape cierra el menú y devuelve el foco al botón", () => {
    session = null
    render(<Navbar />)
    const button = screen.getByRole("button", { name: "Menú" })
    fireEvent.click(button)
    fireEvent.keyDown(document, { key: "Escape" })
    expect(button.getAttribute("aria-expanded")).toBe("false")
    expect(document.activeElement).toBe(button)
  })

  it("el menú: Inicio, Mis reseñas y Notificaciones (antes solo con la campanita)", () => {
    session = { user: { name: "Ana", email: "ana@test.com", image: null } }
    render(<Navbar />)
    fireEvent.click(screen.getByRole("button", { name: "Menú" }))
    expect(screen.getByRole("link", { name: /Inicio/ }).getAttribute("href")).toBe("/")
    expect(screen.getByRole("link", { name: /Mis reseñas/ }).getAttribute("href")).toBe("/reviews")
    expect(screen.getByRole("link", { name: /Notificaciones/ }).getAttribute("href")).toBe("/notificaciones")
  })

  it("en la PC no aparece la lupa del buscador de celular (el CSS de los botones la mostraba)", () => {
    session = null
    render(<Navbar />)
    // jsdom no aplica las media queries: esto es la vista de PC.
    expect(screen.queryByRole("button", { name: "Buscar", hidden: true })).toBeNull()
  })

  it("en la home regenerada por Vercel (ruta '/index') se oculta igual sobre el hero (antes: dos barras)", () => {
    session = null
    pathname = "/index"
    const { container } = render(<Navbar />)
    expect(container.querySelector("nav")!.className).toContain("navbar-home-fixed")
    pathname = "/spots"
  })

  it("oculta sobre el hero, el teclado no entra en ella (inert); en otras páginas sí", () => {
    session = null
    pathname = "/"
    const { container, unmount } = render(<Navbar />)
    expect(container.querySelector("nav")!.hasAttribute("inert")).toBe(true)
    unmount()
    pathname = "/spots"
    const other = render(<Navbar />)
    expect(other.container.querySelector("nav")!.hasAttribute("inert")).toBe(false)
  })
})

describe("Navbar: hover de los botones", () => {
  it("Agregar lugar e Iniciar sesión tienen el mismo hover que el menú y la campanita", async () => {
    const { readFileSync } = await import("node:fs")
    const src = readFileSync("components/layout/NavBarContent.jsx", "utf-8")
    // El selector con su punto escapado (antes "\${sel}" buscaba el texto
    // literal "${sel}", no encontraba nada y la prueba pasaba siempre).
    const hover = (sel: string) => src.match(new RegExp(`${sel.replace(".", "\\.")}:hover \\{([^}]*)\\}`))?.[1].trim()
    expect(hover(".icon-btn")).toBeTruthy()
    expect(hover(".signin-nav-btn")).toBe(hover(".icon-btn"))
  })
})

describe("En el inicio del blog", () => {
  it("en lugar del buscador de lugares, un link para volver a Rumbo (y sin la lupa)", () => {
    pathname = "/blog"
    const { container } = render(<Navbar />)
    expect(screen.getByRole("link", { name: /Explorá Rumbo/ }).getAttribute("href")).toBe("/")
    expect(container.querySelector('button[aria-label="Buscar"]')).toBeNull()
    pathname = "/spots"
  })

  it("en una nota del blog, el buscador sigue", () => {
    pathname = "/blog/una-nota"
    const { container } = render(<Navbar />)
    expect(screen.queryByRole("link", { name: /Explorá Rumbo/ })).toBeNull()
    expect(container.querySelector('button[aria-label="Buscar"]')).not.toBeNull()
    pathname = "/spots"
  })
})
