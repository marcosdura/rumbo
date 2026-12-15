import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

// Página pública de un lugar: qué accesos para sumar contenido ve cada uno.
let session: { id_token: string } | null = null
let viewer = { is_owner: false, is_admin: false, pending: [] as { id: number; kind: string; title: string }[], photo_proposal: null as string | null } as { is_owner: boolean; is_admin: boolean; pending: { id: number; kind: string; title: string }[]; photo_proposal?: string | null; photo_slots?: number | null }
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: session }) }))
let navigation: string[] = []
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (url: string) => navigation.push(url), back: () => navigation.push("back") }),
  usePathname: () => "/spots/x",
}))
let views: { url: string; token: string | undefined }[] = []
let gets: string[] = []
vi.mock("@/lib/api", () => ({
  api: {
    get: (url: string) => { gets.push(url); return Promise.resolve({ data: url.endsWith("/viewer") ? viewer : { average: null, total: 0 } }) },
    post: (url: string, _body: unknown, opts: { token?: string }) => { views.push({ url, token: opts?.token }); return Promise.resolve({ data: null }) },
  },
}))
// Lo pesado de la página (mapa, galería, navbar, reseñas) no importa acá.
// El mapa (MapCard, con next/dynamic): un marcador para saber dónde queda.
vi.mock("next/dynamic", () => ({ default: () => () => <div data-testid="mapa" /> }))
vi.mock("next-cloudinary", () => ({ CldImage: () => null }))
vi.mock("../../../components/layout/Navbar", () => ({ default: () => null }))
vi.mock("../../../components/layout/Footer", () => ({ default: () => null }))
vi.mock("../../../components/spot-detail/SpotImages", () => ({ default: () => null }))
vi.mock("@/components/spot-detail/ReviewsSection", () => ({ default: () => null }))
vi.mock("@/components/spot-detail/FavoriteButton", () => ({ default: ({ variant }: { variant: string }) => <button aria-label={`guardar (${variant})`}>{variant === "icon" ? "❤️" : "❤️ Guardar"}</button> }))
vi.mock("@/components/spot-detail/SpotImagesMobile", () => ({ default: ({ images, actions }: { images?: unknown[]; actions?: React.ReactNode }) => images?.length ? <div className="fotos-celular">fotos del celular{actions}</div> : null }))
vi.mock("../../../components/spot-detail/ExperienciasSection", () => ({ default: () => null }))
vi.mock("@/components/spot-detail/NearbySpots", () => ({ default: ({ spotId, services, title }: { spotId: number; services?: string; title?: string }) => <p>cercanos de {spotId}{services ? ` (${services}: ${title})` : ""}</p> }))

const { default: SpotDetail } = await import("./SpotDetails")

function spot(category: string, extra: Record<string, unknown> = {}) {
  return {
    id: 12, name: "Cerro Arequita", slug: "cerro-arequita", description: "", department: "Lavalleja",
    category: { name: category }, images: [], routes: [], climbing_sectors: [],
    ...extra,
  }
}

afterEach(() => {
  session = null
  viewer = { is_owner: false, is_admin: false, pending: [], photo_proposal: null, photo_slots: null }
})

describe("Página del lugar en el celular", () => {
  const photos = [{ cloudinary_public_id: "a", is_main: true }]

  it("con fotos: volver solo arriba, y guardar y compartir sobre la foto; después el nombre", async () => {
    const { container } = render(<SpotDetail spot={spot("Camping", { images: photos })} />)
    await screen.findByText("Cerro Arequita")
    // El puntaje también va en la barra (en el celular no se ve abajo del nombre).
    expect(container.querySelector(".spot-mobile-bar")!.textContent).toBe("← Volver★—¡Sé el primero en reseñar!")
    const onPhoto = container.querySelector(".fotos-celular")!
    expect(onPhoto.querySelector('[aria-label="Compartir"]')).toBeTruthy()
    expect(onPhoto.textContent).toContain("❤️")
    const order = [...container.querySelectorAll(".spot-mobile-bar, .spot-mobile-only, h1")].map(el => el.tagName === "H1" ? "nombre" : el.className)
    expect(order).toEqual(["spot-mobile-bar", "spot-mobile-only", "nombre"])
  })

  it("sin fotos, guardar y compartir quedan al lado de volver", async () => {
    const { container } = render(<SpotDetail spot={spot("Camping")} />)
    await screen.findByText("Cerro Arequita")
    expect(container.querySelector(".spot-mobile-bar")!.textContent).toBe("← Volver★—¡Sé el primero en reseñar!❤️🔗")
  })

  it("el departamento va al lado del nombre y las actividades en su fila, con +n después de dos", async () => {
    const cats = [{ name: "Camping" }, { name: "Trekking" }, { name: "Kayak" }, { name: "Surf" }]
    const { container } = render(<SpotDetail spot={spot("Camping", { categories: cats })} />)
    await screen.findByText("Cerro Arequita")
    expect(container.querySelector(".spot-title-row")!.textContent).toBe("Cerro ArequitaLavalleja")
    const row = container.querySelector(".spot-activities")!
    expect([...row.querySelectorAll("a")].map(a => a.className)).toEqual(["spot-dept-mobile", "", "", "spot-activity-extra", "spot-activity-extra"])
    expect(row.querySelector(".spot-activities-more")!.textContent).toBe("+2")
    const { readFileSync } = await import("node:fs")
    const css = readFileSync("app/spots/[slug]/spot-page.css", "utf-8")
    const mobile = css.slice(css.indexOf("@media (max-width: 768px)"))
    for (const rule of [".spot-desktop-only { display: none; }", ".spot-actions { display: none; }", ".spot-activity-extra { display: none; }", ".spot-activities-more { display: block; }", ".spot-dept-title { display: none; }", ".spot-dept-mobile { display: block; }"]) {
      expect(mobile).toContain(rule)
    }
    expect(css.slice(0, css.indexOf("@media (max-width: 768px)"))).toContain(".spot-activities-more { display: none; }")
    // El puntaje de la barra, más chico; la foto, más alta que 4:3.
    expect(mobile).toContain(".spot-mobile-bar .rating-badge { font-size: 13px;")
    expect(css).toContain("aspect-ratio: 10 / 9;")
  })
})

describe("Página del lugar: el orden del contenido", () => {
  it("descripción, la card de detalles, el mapa y el aviso de errores justo antes de las reseñas", async () => {
    const { container } = render(<SpotDetail spot={spot("Camping", { description: "Un lugar lindo", lat: -34, lng: -55 })} />)
    await screen.findByText("Cerro Arequita")
    const description = screen.getByText("Un lugar lindo")
    const info = container.querySelector(".spot-info-card")!
    const map = screen.getByTestId("mapa")
    const reviews = container.querySelector("#reviews")!
    const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(before(description, info)).toBe(true)
    expect(before(info, map)).toBe(true)
    const reportBox = container.querySelector(".spot-report-box")!
    expect(map.nextElementSibling).toBe(reportBox)
    expect(reportBox.nextElementSibling).toBe(reviews)
    // Detalles, información práctica y contacto en columnas.
    expect(info.querySelector(".detail-columns")).toBeTruthy()
  })
})

describe("Página del lugar: está al día", () => {
  it("dice cuándo se actualizó y, a la vista, cómo avisar un error", async () => {
    const { container } = render(<SpotDetail spot={spot("Camping", { info_updated_at: "2026-10-21T15:00:00+00:00" })} />)
    await screen.findByText("Cerro Arequita")
    const box = container.querySelector(".spot-report-box")!
    expect(box.textContent).toContain("¿Algo cambió, falta o está mal?")
    expect(box.textContent).toContain("Última actualización: 21 de octubre de 2026. Sugerí un cambio o avisá de un error.")
    expect(screen.getByRole("button", { name: "✏️ Sugerir un cambio o avisar un error" })).toBeTruthy()
  })

  it("sin fecha de actualización, igual invita a avisar", async () => {
    const { container } = render(<SpotDetail spot={spot("Camping", { info_updated_at: null })} />)
    await screen.findByText("Cerro Arequita")
    expect(container.querySelector(".spot-report-box p + p")!.textContent).toBe("Sugerí un cambio o avisá de un error.")
  })
})

describe("Página del lugar: accesos para sumar contenido", () => {
  it("escalada sin sectores invita a sugerir uno, aun sin sesión", async () => {
    render(<SpotDetail spot={spot("Escalada")} />)
    const link = await screen.findByRole("link", { name: "＋ Sugerir un sector" })
    expect(link.getAttribute("href")).toBe("/agregar-lugar?sumar=sector&spot=12")
  })

  it("escalada con sectores también ofrece sugerir", async () => {
    render(<SpotDetail spot={spot("Escalada", { climbing_sectors: [{ id: 1, name: "Norte", slug: "norte", routes_count: 0 }] })} />)
    expect(await screen.findByRole("link", { name: "＋ Sugerir un sector" })).toBeTruthy()
  })

  it("trekking: sumar rutas solo lo ve el dueño", async () => {
    render(<SpotDetail spot={spot("Trekking")} />)
    await screen.findByText("Cerro Arequita")
    expect(screen.queryByRole("link", { name: "＋ Agregar una ruta" })).toBeNull()
  })

  it("el dueño ve Administrar y Agregar una ruta", async () => {
    session = { id_token: "t" }
    viewer = { is_owner: true, is_admin: false, pending: [] }
    render(<SpotDetail spot={spot("Trekking")} />)
    expect((await screen.findByRole("link", { name: "Administrar →" })).getAttribute("href")).toBe("/dashboard/spots/12")
    expect(screen.getByRole("link", { name: "＋ Agregar una ruta" }).getAttribute("href")).toBe("/agregar-lugar?sumar=ruta&spot=12")
  })

  it("el autor ve sus aportes en revisión en ese lugar", async () => {
    session = { id_token: "t" }
    viewer = { is_owner: false, is_admin: false, pending: [{ id: 3, kind: "climbing_sector", title: "Sector Norte" }] }
    render(<SpotDetail spot={spot("Escalada")} />)
    expect(await screen.findByText(/Tenés en revisión en este lugar: Sector Norte \(sector de escalada\)/)).toBeTruthy()
    expect(screen.queryByRole("link", { name: "Administrar →" })).toBeNull()
  })

  it("una playa muestra las escuelas de surf cercanas e invita a sumar la tuya", async () => {
    render(<SpotDetail spot={spot("Surf")} />)
    expect(screen.getByText("cercanos de 12 (surf: Escuelas de surf cerca)")).toBeTruthy()
    expect((await screen.findByRole("link", { name: "＋ Sumar tu escuela de surf" })).getAttribute("href")).toBe("/agregar-lugar")
  })

  it("una escuela de surf muestra sus datos (y no las escuelas cercanas)", () => {
    render(<SpotDetail spot={spot("Surf", { surf_detail: {
      class_type: "grupal", duration: 1.5, equipment_include: true, levels: ["principiante"], languages: ["espanol"],
      price_note: "por clase", operates_at: "Playa El Emir",
    } })} />)
    expect(screen.getByText("La escuela")).toBeTruthy()
    expect(screen.getByText("📍 Playa El Emir")).toBeTruthy()
    expect(screen.getByText("👥 Grupal")).toBeTruthy()
    expect(screen.queryByText(/Escuelas de surf cerca/)).toBeNull()
    expect(screen.queryByRole("link", { name: "＋ Sumar tu escuela de surf" })).toBeNull()
  })

  it("una laguna muestra los servicios de kayak cercanos; un servicio, sus datos", () => {
    const { unmount } = render(<SpotDetail spot={spot("Kayak")} />)
    expect(screen.getByText("cercanos de 12 (kayak: Servicios de kayak cerca)")).toBeTruthy()
    unmount()
    render(<SpotDetail spot={spot("Kayak", { kayak_service_detail: {
      water_type: "lago", difficulty: "facil", duration: null, kayak_type: null, rental_available: true,
      includes_guide: null, includes_life_jacket: null, price_note: null, operates_at: null,
    } })} />)
    expect(screen.getByText("El servicio")).toBeTruthy()
    expect(screen.getByText("🏪 Disponible")).toBeTruthy()
  })

  it("cualquiera puede reportar el lugar, menos su dueño", async () => {
    render(<SpotDetail spot={spot("Camping")} />)
    expect(await screen.findByRole("button", { name: "✏️ Sugerir un cambio o avisar un error" })).toBeTruthy()
  })

  it("el dueño no ve Reportar en su propio lugar", async () => {
    session = { id_token: "t" }
    viewer = { is_owner: true, is_admin: false, pending: [] }
    render(<SpotDetail spot={spot("Camping")} />)
    await screen.findByRole("link", { name: "Administrar →" })
    expect(screen.queryByRole("button", { name: "✏️ Sugerir un cambio o avisar un error" })).toBeNull()
  })
})

describe("Página del lugar sugerido por un visitante", () => {
  it("avisa que está a confirmar y ofrece reclamarlo", async () => {
    render(<SpotDetail spot={spot("Camping", { suggested_by_visitor: true })} />)
    expect(await screen.findByText(/la información está a confirmar/)).toBeTruthy()
    expect(screen.getByRole("button", { name: "¿Sos el responsable o dueño? Reclamalo" })).toBeTruthy()
  })

  it("un lugar cargado por su responsable no muestra el aviso", async () => {
    render(<SpotDetail spot={spot("Camping")} />)
    await screen.findByText("Cerro Arequita")
    expect(screen.queryByText(/la información está a confirmar/)).toBeNull()
  })

  it("registra la visita al lugar, una vez", async () => {
    views = []
    render(<SpotDetail spot={spot("Camping")} />)
    await screen.findByText("Cerro Arequita")
    expect(views).toEqual([{ url: "/spots/12/view", token: undefined }])
  })
})

describe("Página del lugar: encabezado y panel", () => {
  it("el puntaje viene con el lugar, sin pedirlo aparte", async () => {
    gets = []
    const { container } = render(<SpotDetail spot={spot("Camping", { average_rating: 4.6, review_count: 12 })} />)
    await screen.findByText("Cerro Arequita")
    // En la barra del celular y en el encabezado (cada tamaño muestra uno).
    for (const where of [".spot-mobile-bar .rating-badge", ".spot-rating-wrap .rating-badge"]) {
      expect(container.querySelector(where)!.textContent).toBe("★4.612 reseñas")
    }
    expect(gets.filter(u => u.includes("/reviews/"))).toEqual([])
  })

  it("avisa en el encabezado si está fuera de temporada", async () => {
    const month = new Date().getMonth() + 1
    const next = (month % 12) + 1
    // Temporada de un solo mes, el que viene: hoy está cerrado.
    render(<SpotDetail spot={spot("Camping", { season_start: next, season_end: next })} />)
    expect(await screen.findByText(/⚠️ Fuera de temporada · abre en/)).toBeTruthy()
  })

  it("el panel no repite departamento, categoría ni acceso", async () => {
    render(<SpotDetail spot={spot("Camping", { price: 450, is_public: false, pets_allowed: true })} />)
    await screen.findByText("Cerro Arequita")
    expect(screen.getByText("$450 / noche")).toBeTruthy()
    expect(screen.getByText("Acepta mascotas")).toBeTruthy()
    expect(screen.queryByText("Departamento")).toBeNull()
    expect(screen.queryByText("Categoría")).toBeNull()
    expect(screen.queryByText("🔒 Privado")).toBeNull()
  })
})

describe("Página del lugar: contacto y orden en el celular", () => {
  it("WhatsApp con mensaje; el email abre el correo y se puede copiar", async () => {
    render(<SpotDetail spot={spot("Camping", { whatsapp: "099 123 456", email: "hola@aguada.uy" })} />)
    await screen.findByText("Cerro Arequita")
    const wa = screen.getByRole("link", { name: /099 123 456/ }).getAttribute("href")!
    expect(new URL(wa).searchParams.get("text")).toBe("Hola, te escribo por Cerro Arequita, que vi en Rumbo.")
    expect(screen.getByRole("link", { name: "hola@aguada.uy" }).getAttribute("href")).toBe("mailto:hola@aguada.uy")
    expect(screen.getByRole("button", { name: "Copiar" })).toBeTruthy()
  })

  it("en el celular el panel de detalles va antes que la descripción", async () => {
    // Los estilos de la página están en spot-page.css.
    const { readFileSync } = await import("node:fs")
    const css = readFileSync("app/spots/[slug]/spot-page.css", "utf-8")
    const mobile = css.slice(css.indexOf("@media (max-width: 768px)"))
    expect(mobile).toMatch(/\.spot-info-card \{[^}]*order: -1;/)
  })
})

describe("Página del lugar: para seguir navegando", () => {
  it("las pills llevan a la actividad en ese departamento y a los lugares del departamento", async () => {
    render(<SpotDetail spot={spot("Camping", { categories: [{ id: 1, name: "Camping" }, { id: 2, name: "Trekking" }] })} />)
    await screen.findByText("Cerro Arequita")
    expect(screen.getByRole("link", { name: /Trekking/ }).getAttribute("href")).toBe("/lugares/trekking/lavalleja")
    expect(screen.getAllByRole("link", { name: "Lavalleja" })[0].getAttribute("href")).toBe("/lugares/lavalleja")
  })

  it("muestra los cercanos del lugar", async () => {
    render(<SpotDetail spot={spot("Camping")} />)
    expect(await screen.findByText("cercanos de 12")).toBeTruthy()
  })

  it("← Volver: entrando por un link de afuera va a la búsqueda", async () => {
    navigation = []
    render(<SpotDetail spot={spot("Camping")} />)
    // Solo se ve en el celular (display: none en escritorio).
    fireEvent.click(await screen.findByText("← Volver"))
    expect(navigation).toEqual(["/search"])
  })
})

describe("Página del lugar: accesibilidad", () => {
  it("ir a las reseñas es un botón (se puede usar con teclado)", async () => {
    render(<SpotDetail spot={spot("Camping", { average_rating: 4.6, review_count: 12 })} />)
    expect((await screen.findAllByText("12 reseñas")).map(el => el.tagName)).toEqual(["BUTTON", "BUTTON"])
  })
})

describe("Vista previa (admin o dueño)", () => {
  it("avisa que no está publicado y no cuenta como visita", async () => {
    views = []
    render(<SpotDetail spot={spot("Camping", { is_approved: false })} preview />)
    await screen.findByText("Cerro Arequita")
    expect(screen.getByRole("status").textContent).toContain("todavía no está publicado")
    expect(views).toEqual([])
  })

  it("en la página pública, sin aviso", async () => {
    render(<SpotDetail spot={spot("Camping")} />)
    await screen.findByText("Cerro Arequita")
    expect(screen.queryByText(/Vista previa/)).toBeNull()
  })
})

describe("Aviso de lugar sin dueño", () => {
  const WARNING = /no lo administra su dueño/

  it("sin dueño advierte que la información puede estar mal", async () => {
    render(<SpotDetail spot={spot("Camping", { open_to_photos: true })} />)
    expect(await screen.findByText(WARNING)).toBeTruthy()
  })

  it("con dueño no; y si lo sugirió un visitante, solo el aviso de eso", async () => {
    const { unmount } = render(<SpotDetail spot={spot("Camping", { open_to_photos: false })} />)
    await screen.findByText("Cerro Arequita")
    expect(screen.queryByText(WARNING)).toBeNull()
    unmount()
    render(<SpotDetail spot={spot("Camping", { open_to_photos: true, suggested_by_visitor: true })} />)
    expect(await screen.findByText(/la información está a confirmar/)).toBeTruthy()
    expect(screen.queryByText(WARNING)).toBeNull()
  })
})

describe("Sumar fotos", () => {
  const photos = [{ cloudinary_public_id: "a", is_main: true }]

  it("un lugar sin dueño y sin fotos: si alguien ya mandó, lo dice (también sin sesión)", async () => {
    gets = []
    viewer = { ...viewer, photo_proposal: "other" }
    render(<SpotDetail spot={spot("Camping", { open_to_photos: true })} />)
    expect(await screen.findByText("Alguien ya mandó fotos de este lugar: están en revisión.")).toBeTruthy()
    expect(gets).toContain("/spots/12/viewer")
  })

  it("un lugar sin dueño con fotos: debajo, sumar más", async () => {
    viewer = { ...viewer, photo_slots: 9 }
    render(<SpotDetail spot={spot("Camping", { open_to_photos: true, images: photos })} />)
    expect(await screen.findByRole("button", { name: "＋ Sumar fotos" })).toBeTruthy()
  })

  it("un lugar con dueño: nadie más suma, y sin sesión no pregunta nada", async () => {
    gets = []
    render(<SpotDetail spot={spot("Camping", { open_to_photos: false, images: photos })} />)
    await screen.findByText("Cerro Arequita")
    expect(gets).not.toContain("/spots/12/viewer")
    expect(screen.queryByRole("button", { name: /Sumar fotos|Subir fotos/ })).toBeNull()
  })
})

it("las comodidades de un camping importado (sin camping_detail) se ven", async () => {
  render(<SpotDetail spot={spot("Camping", { camping_detail: null, amenities: [{ id: 7, name: "Parrillero" }] })} />)
  expect(await screen.findByText(/Parrillero/)).toBeTruthy()
})
