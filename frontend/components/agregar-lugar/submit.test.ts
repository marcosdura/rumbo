import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Failure } from "./submit"

// La API simulada es una función común y no un vi.fn: Vitest 4 sigue las
// promesas que devuelve un vi.fn y reporta la rechazada del test de error
// como "rechazo sin manejar", aunque el código la atrape.
type Response = { data: { id: number; is_approved?: boolean } }
let responses: (() => Promise<Response>)[] = []
let calls: unknown[][] = []
vi.mock("@/lib/api", () => ({
  api: {
    post: (...args: unknown[]) => {
      calls.push(args)
      return responses.shift()!()
    },
    put: (...args: unknown[]) => {
      calls.push(args)
      return responses.shift()!()
    },
  },
}))
let uploads = 0
vi.mock("@/lib/uploadImage", () => ({
  uploadImageToCloudinary: () => { uploads++; return Promise.resolve({ publicId: "rumbo/spots/1/abc", url: "https://res.cloudinary.com/x.jpg" }) },
}))
const ok = (is_approved: boolean, id = 1) => () => Promise.resolve({ data: { id, is_approved } })
const fail = () => Promise.reject(new Error("500"))
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }))

const { submitNewTrekkingRoute, submitNewClimbingSector, submitNewClimbingRoute, submitAgregarLugar, retryFailures } = await import("./submit")
const constants = await import("./constants")

let failures: Failure[] = []
function handlers() {
  return { setSubmitting: vi.fn(), setError: vi.fn(), setSuccess: vi.fn(), setFailures: (f: Failure[]) => { failures = f } }
}

const route = { name: "Sendero" } as never
const climbingRoute = { name: "La Diagonal", grade: "6a" } as never
const sector = { name: "Sector Norte" } as never
const urls = () => calls.map(c => c[0])

beforeEach(() => {
  responses = []
  calls = []
  failures = []
})

describe("sumar a un lugar existente", () => {
  it("ruta de trekking en revisión", async () => {
    responses = [ok(false)]
    const h = handlers()
    await submitNewTrekkingRoute({ trekkingSpotId: 4, token: "t", routes: [route], ...h })
    expect(h.setSuccess).toHaveBeenCalledWith("pending")
  })

  it("ruta de trekking publicada directo (lugar propio sin aprobar)", async () => {
    responses = [ok(true)]
    const h = handlers()
    await submitNewTrekkingRoute({ trekkingSpotId: 4, token: "t", routes: [route], ...h })
    expect(h.setSuccess).toHaveBeenCalledWith("published")
  })

  it("el sector manda aproximación, sol y roca; vacío = no sé (null)", async () => {
    responses = [ok(false, 9)]
    const h = handlers()
    const sec = { ...constants.defaultSector(), name: "Placa", approach_minutes: "30", sun_exposure: "sol" }
    await submitNewClimbingSector({ climbingSpotId: 4, token: "t", sectors: [sec], sectorRoutes: [], ...h })
    expect(calls[0][1]).toMatchObject({ approach_minutes: 30, sun_exposure: "sol", rock_type: null })
  })

  it("sector sugerido: el resultado es el del sector", async () => {
    responses = [ok(false, 9), ok(false)]  // sector, vía
    const h = handlers()
    await submitNewClimbingSector({ climbingSpotId: 4, token: "t", sectors: [sector], sectorRoutes: [climbingRoute], ...h })
    expect(calls[1][1]).toMatchObject({ sector_id: 9 })
    expect(h.setSuccess).toHaveBeenCalledWith("pending")
    expect(failures).toEqual([])
  })

  it("vía nueva en un sector existente", async () => {
    responses = [ok(false)]
    const h = handlers()
    await submitNewClimbingRoute({ climbingSpotId: 12, climbingSectorId: 9, token: "t", climbingNewRoutes: [climbingRoute], ...h })
    expect(h.setSuccess).toHaveBeenCalledWith("pending")
  })

  it("si el backend rechaza, muestra error y no éxito", async () => {
    responses = [fail]
    const h = handlers()
    await submitNewTrekkingRoute({ trekkingSpotId: 4, token: "t", routes: [route], ...h })
    expect(h.setSuccess).not.toHaveBeenCalled()
    expect(h.setError).toHaveBeenCalledWith("No se pudo guardar la ruta. Intentá de nuevo.")
    expect(h.setSubmitting).toHaveBeenLastCalledWith(false)
  })
})

describe("si falla una parte, se avisa y se reintenta sin duplicar", () => {
  it("dos rutas y falla la segunda: éxito, aviso con su nombre y el reintento solo manda esa", async () => {
    responses = [ok(false), fail]
    const h = handlers()
    await submitNewTrekkingRoute({ trekkingSpotId: 4, token: "t", routes: [{ name: "A" }, { name: "B" }] as never, ...h })
    expect(h.setSuccess).toHaveBeenCalledWith("pending")
    expect(failures.map(f => f.label)).toEqual(["Ruta «B»"])

    calls = []
    responses = [ok(false)]
    expect(await retryFailures(failures)).toEqual([])
    expect(calls).toHaveLength(1)
    expect(calls[0][1]).toMatchObject({ name: "B" })
  })

  it("se crea el sector y falla una vía: no se vuelve a crear el sector al reintentar", async () => {
    responses = [ok(false, 9), fail]
    const h = handlers()
    await submitNewClimbingSector({ climbingSpotId: 4, token: "t", sectors: [sector], sectorRoutes: [climbingRoute], ...h })
    expect(h.setSuccess).toHaveBeenCalledWith("pending")
    expect(failures.map(f => f.label)).toEqual(["Vías del sector «Sector Norte»"])

    calls = []
    responses = [ok(false)]
    await retryFailures(failures)
    expect(urls()).toEqual(["/climbingroutes/"])
    expect(calls[0][1]).toMatchObject({ sector_id: 9 })
  })

  it("si falla el sector, no se creó nada: error común para volver a enviar", async () => {
    responses = [fail]
    const h = handlers()
    await submitNewClimbingSector({ climbingSpotId: 4, token: "t", sectors: [sector], sectorRoutes: [], ...h })
    expect(h.setSuccess).not.toHaveBeenCalled()
    expect(h.setError).toHaveBeenCalledWith("No se pudo guardar el sector. Intentá de nuevo.")
  })

  it("lugar nuevo de escalada: si falla un sector, el lugar se envía igual y se avisa", async () => {
    responses = [ok(false, 30), ok(true), fail]  // lugar, foto, sector
    const h = handlers()
    await submitAgregarLugar({
      selectedCat: constants.CATEGORIES.find(c => c.name === "Escalada")!,
      token: "t",
      basic: { ...constants.emptyBasic(), name: "Arequita", lat: "-34", lng: "-55", pets_allowed: true, cell_signal: false },
      isPublic: null, publicTransport: null, isResponsible: false, selectedAmenities: [], additionalCategories: [],
      motorhomeDetail: constants.defaultMotorhomeDetail(), campingDetail: constants.defaultCampingDetail(),
      glampingDetail: constants.defaultGlampingDetail(), glampingUnits: [],
      selectedGlampingAmenities: [], selectedCampingAmenities: [],
      trekkingFeatures: constants.defaultTrekkingFeatures(), routes: [],
      sectors: [{ ...constants.defaultSector(), name: "Norte" }], sectorRoutes: [],
      surf: constants.defaultSurf(), kayak: constants.defaultKayak(), images: [new File(["x"], "a.jpg")],
      ownerEmail: "a@b.com", experiences: [],
      setUploadProgress: () => {}, ...h,
    })
    expect(h.setSuccess).toHaveBeenCalledWith("spot")
    expect(failures.map(f => f.label)).toEqual(["Sector «Norte» y sus vías"])
    expect(urls().filter(u => u === "/spots")).toHaveLength(1)
    // Lo cargó como visitante: el backend lo pasa al admin al aprobarlo.
    expect(calls[0][1]).toMatchObject({ is_responsible: false })
    // Información práctica: lo que no se sabe va null.
    expect(calls[0][1]).toMatchObject({ pets_allowed: true, cell_signal: false, reservation_required: null })

    calls = []
    responses = [ok(false, 40)]
    await retryFailures(failures)
    expect(urls()).toEqual(["/sectors/"])
    expect(calls[0][1]).toMatchObject({ spot_id: 30, name: "Norte" })
  })

  it("una escuela o un servicio es un lugar: se crea y después se guardan sus datos (null = no sé)", async () => {
    const base = {
      token: "t", isPublic: null, publicTransport: null, isResponsible: true, selectedAmenities: [], additionalCategories: [],
      motorhomeDetail: constants.defaultMotorhomeDetail(), campingDetail: constants.defaultCampingDetail(),
      glampingDetail: constants.defaultGlampingDetail(), glampingUnits: [],
      selectedGlampingAmenities: [], selectedCampingAmenities: [],
      trekkingFeatures: constants.defaultTrekkingFeatures(), routes: [], sectors: [], sectorRoutes: [],
      images: [new File(["x"], "a.jpg")], ownerEmail: "a@b.com", experiences: [],
      setUploadProgress: () => {},
    }
    const basic = { ...constants.emptyBasic(), name: "Escuela Ola", price: "1200", lat: "-34.9", lng: "-54.9", operates_at: " Playa El Emir " }
    responses = [ok(false, 50), ok(true), ok(true)]  // lugar, foto, datos de la escuela
    const h = handlers()
    await submitAgregarLugar({
      ...base, ...h, basic, selectedCat: constants.CATEGORIES.find(c => c.name === "Surf")!,
      surf: { ...constants.defaultSurf(), levels: ["principiante"], duration: "1.5", price_note: "por clase" }, kayak: constants.defaultKayak(),
    })
    expect(h.setSuccess).toHaveBeenCalledWith("spot")
    expect(calls[0]).toEqual(expect.arrayContaining(["/spots"]))
    expect(calls[0][1]).toMatchObject({ name: "Escuela Ola", price: 1200 })
    const detail = calls.find(c => c[0] === "/spots/50/surf-detail")!
    expect(detail[1]).toEqual({
      class_type: null, duration: 1.5, equipment_include: null, levels: ["principiante"], languages: null,
      price_note: "por clase", operates_at: "Playa El Emir",
    })

    calls = []
    responses = [ok(false, 60), ok(true), ok(true)]
    await submitAgregarLugar({
      ...base, ...handlers(), basic, selectedCat: constants.CATEGORIES.find(c => c.name === "Kayak")!,
      surf: constants.defaultSurf(), kayak: { ...constants.defaultKayak(), water_type: "lago", includes_guide: true },
    })
    const kayak = calls.find(c => c[0] === "/spots/60/kayak-detail")!
    expect(kayak[1]).toMatchObject({ water_type: "lago", includes_guide: true, includes_life_jacket: null, operates_at: "Playa El Emir" })
  })

  it("si fallan los datos de la escuela, el lugar ya está: se avisa y se reintenta", async () => {
    responses = [ok(false, 50), ok(true), fail]
    await submitAgregarLugar({
      token: "t", isPublic: null, publicTransport: null, isResponsible: true, selectedAmenities: [], additionalCategories: [],
      motorhomeDetail: constants.defaultMotorhomeDetail(), campingDetail: constants.defaultCampingDetail(),
      glampingDetail: constants.defaultGlampingDetail(), glampingUnits: [], selectedGlampingAmenities: [], selectedCampingAmenities: [],
      trekkingFeatures: constants.defaultTrekkingFeatures(), routes: [], sectors: [], sectorRoutes: [],
      images: [new File(["x"], "a.jpg")], ownerEmail: "a@b.com", experiences: [], setUploadProgress: () => {}, ...handlers(),
      basic: { ...constants.emptyBasic(), name: "Escuela", lat: "-34", lng: "-55", operates_at: "La Brava" },
      selectedCat: constants.CATEGORIES.find(c => c.name === "Surf")!, surf: constants.defaultSurf(), kayak: constants.defaultKayak(),
    })
    expect(failures.map(f => f.label)).toEqual(["Datos de la escuela"])
    calls = []
    responses = [ok(true)]
    await retryFailures(failures)
    expect(urls()).toEqual(["/spots/50/surf-detail"])
  })
})

describe("fotos de rutas, sectores y vías al crearlas", () => {
  const photo = new File(["x"], "a.jpg", { type: "image/jpeg" })

  it("ruta nueva: se crea y después se registran sus fotos", async () => {
    responses = [ok(false, 31), ok(false)]
    const h = handlers()
    await submitNewTrekkingRoute({ trekkingSpotId: 4, token: "t", routes: [{ name: "Cumbre", photos: [photo, photo] }] as never, ...h })
    expect(urls()).toEqual(["/routes/", "/photos"])
    expect(calls[1][1]).toEqual({ target: "trekking_route", target_id: 31, public_ids: ["rumbo/spots/1/abc", "rumbo/spots/1/abc"] })
    expect(failures).toEqual([])
  })

  it("sin fotos no pide nada más", async () => {
    responses = [ok(false, 31)]
    await submitNewTrekkingRoute({ trekkingSpotId: 4, token: "t", routes: [{ name: "Cumbre", photos: [] }] as never, ...handlers() })
    expect(urls()).toEqual(["/routes/"])
  })

  it("sector nuevo: fotos del sector y de cada vía con su id", async () => {
    responses = [ok(false, 9), ok(false, 50), ok(false, 51), ok(false), ok(false)]
    const vias = [{ name: "A", photos: [] }, { name: "B", photos: [photo] }]
    await submitNewClimbingSector({ climbingSpotId: 3, token: "t", sectors: [{ name: "Norte", photos: [photo] }] as never, sectorRoutes: vias as never, ...handlers() })
    expect(urls()).toEqual(["/sectors/", "/climbingroutes/", "/climbingroutes/", "/photos", "/photos"])
    expect(calls[3][1]).toMatchObject({ target: "climbing_sector", target_id: 9 })
    expect(calls[4][1]).toMatchObject({ target: "climbing_route", target_id: 51 })
  })

  it("vía nueva en un sector existente, con fotos", async () => {
    responses = [ok(false, 70), ok(false)]
    await submitNewClimbingRoute({ climbingSpotId: 12, climbingSectorId: 9, token: "t", climbingNewRoutes: [{ name: "Diedro", photos: [photo] }] as never, ...handlers() })
    expect(calls[1][1]).toMatchObject({ target: "climbing_route", target_id: 70 })
  })

  it("si falla el registro de las fotos, se avisa y el reintento no las vuelve a subir ni crea otra ruta", async () => {
    responses = [ok(false, 31), fail]
    const h = handlers()
    await submitNewTrekkingRoute({ trekkingSpotId: 4, token: "t", routes: [{ name: "Cumbre", photos: [photo] }] as never, ...h })
    expect(h.setSuccess).toHaveBeenCalledWith("pending")
    expect(failures.map(f => f.label)).toEqual(["Fotos de Ruta «Cumbre»"])
    calls = []
    uploads = 0
    responses = [ok(false)]
    expect(await retryFailures(failures)).toEqual([])
    expect(urls()).toEqual(["/photos"])
    // Ya estaban en Cloudinary: no se vuelven a subir.
    expect(uploads).toBe(0)
  })

  it("si no se creó la ruta, sus fotos fallan también y se reintentan después de la ruta", async () => {
    // La primera ruta falla; la segunda (sin fotos) se crea: es un éxito parcial.
    const h = handlers()
    responses = [fail, ok(false, 40)]
    await submitNewTrekkingRoute({ trekkingSpotId: 4, token: "t", routes: [{ name: "A", photos: [photo] }, { name: "B", photos: [] }] as never, ...h })
    expect(failures.map(f => f.label)).toEqual(["Ruta «A»", "Fotos de Ruta «A»"])
    calls = []
    responses = [ok(false, 31), ok(false)]
    expect(await retryFailures(failures)).toEqual([])
    expect(urls()).toEqual(["/routes/", "/photos"])
    expect(calls[1][1]).toMatchObject({ target_id: 31 })
  })
})

describe("lugar nuevo: fotos de sus rutas y sectores", () => {
  const photo = new File(["x"], "a.jpg", { type: "image/jpeg" })
  const params = (cat: string, extra: object) => ({
    selectedCat: constants.CATEGORIES.find(c => c.name === cat)!,
    token: "t",
    basic: { ...constants.emptyBasic(), name: "Cerro", lat: "-34", lng: "-55" },
    isPublic: null, publicTransport: null, isResponsible: true, selectedAmenities: [], additionalCategories: [],
    motorhomeDetail: constants.defaultMotorhomeDetail(), campingDetail: constants.defaultCampingDetail(),
    glampingDetail: constants.defaultGlampingDetail(), glampingUnits: [],
    selectedGlampingAmenities: [], selectedCampingAmenities: [],
    trekkingFeatures: constants.defaultTrekkingFeatures(), routes: [], sectors: [], sectorRoutes: [],
    surf: constants.defaultSurf(), kayak: constants.defaultKayak(), images: [new File(["x"], "a.jpg")],
    ownerEmail: "a@b.com", experiences: [],
    setUploadProgress: () => {}, ...extra,
  })

  it("trekking: la ruta y después sus fotos, en la carpeta del lugar", async () => {
    responses = [ok(false, 30), ok(true), ok(false, 31), ok(false)]  // lugar, foto, ruta, fotos de la ruta
    const h = handlers()
    await submitAgregarLugar({ ...params("Trekking", { routes: [{ ...constants.defaultRoute(), name: "Cumbre", photos: [photo] }] }), ...h } as never)
    expect(urls().slice(2)).toEqual(["/routes/", "/photos"])
    expect(calls[3][1]).toMatchObject({ target: "trekking_route", target_id: 31 })
    expect(failures).toEqual([])
  })

  it("escalada: el sector, sus vías y después las fotos de cada uno", async () => {
    responses = [ok(false, 30), ok(true), ok(false, 9), ok(false, 50), ok(false), ok(false)]
    const sectors = [{ ...constants.defaultSector(), name: "Norte", photos: [photo] }]
    const sectorRoutes = [{ ...constants.defaultClimbingRouteItem(0), name: "A", photos: [photo] }]
    await submitAgregarLugar({ ...params("Escalada", { sectors, sectorRoutes }), ...handlers() } as never)
    expect(urls().slice(2)).toEqual(["/sectors/", "/climbingroutes/", "/photos", "/photos"])
    expect(calls[4][1]).toMatchObject({ target: "climbing_sector", target_id: 9 })
    expect(calls[5][1]).toMatchObject({ target: "climbing_route", target_id: 50 })
  })

  it("sin fotos no se crea, salvo que lo cargue el admin", async () => {
    const h = handlers()
    await submitAgregarLugar({ ...params("Camping", { images: [] }), ...h } as never)
    expect(h.setError).toHaveBeenCalledWith("Debés subir al menos una imagen.")
    expect(calls).toEqual([])

    responses = [ok(true, 70), ok(true)]  // lugar y datos del camping, sin fotos
    const admin = handlers()
    await submitAgregarLugar({ ...params("Camping", { images: [], isAdmin: true }), ...admin } as never)
    expect(urls()).toEqual(["/spots", "/spots/70/camping"])
    expect(admin.setSuccess).toHaveBeenCalled()
  })
})
