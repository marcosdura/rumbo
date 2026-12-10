"use client"
import { Suspense, useState, useEffect, useRef, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { DEPARTMENTS as departments } from "@/components/agregar-lugar/constants"
import { api } from "@/lib/api"
import { CATEGORY_EMOJI as ACTIVITY_EMOJI } from "@/lib/categories"
import { getLocality, kindLabel, type Locality } from "@/lib/localities"
import { fold as normalize } from "@/lib/text"
import "./search-bar.css"

export const activities = ["Camping", "Glamping", "Escalada", "Kayak", "Trekking", "Surf", "Motorhome"]

// Un lugar sugerido mientras se escribe en "Dónde" (GET /spots/suggest).
type PlaceSuggestion = { id: number; name: string; slug: string; department: string | null; category: string | null }
// Lo que se puede elegir en "Dónde": un departamento, una localidad (busca
// lo que hay cerca: ?near=), un lugar (lleva a su página) o buscar el texto
// escrito en los nombres.
type WhereOption =
  | { kind: "department"; value: string }
  | { kind: "locality"; locality: Locality }
  | { kind: "place"; place: PlaceSuggestion }
  | { kind: "text"; value: string }

const HEADINGS: Partial<Record<WhereOption["kind"], string>> = { locality: "Ciudades, pueblos y balnearios", place: "Lugares" }

// Desde cuántas letras se piden lugares, y cuánto se espera a que termine de
// escribir (no un pedido por tecla).
const SUGGEST_MIN = 2
const SUGGEST_DELAY_MS = 200

// useSearchParams obliga a un <Suspense> para que las páginas se puedan
// armar estáticas (el buscador está en el navbar de todas). Mientras tanto
// se muestra la misma barra vacía: no salta nada.
const NO_PARAMS = new URLSearchParams()

type SearchBarProps = { onSearch?: () => void; hero?: boolean; compact?: boolean }
// Lo que se lee de la URL (useSearchParams o, mientras carga, nada).
type Params = { get(name: string): string | null; toString(): string }

export default function SearchBar(props: SearchBarProps) {
  return (
    <Suspense fallback={<SearchBarFields {...props} searchParams={NO_PARAMS} />}>
      <SearchBarFromUrl {...props} />
    </Suspense>
  )
}

function SearchBarFromUrl(props: SearchBarProps) {
  return <SearchBarFields {...props} searchParams={useSearchParams()} />
}

function SearchBarFields({ onSearch, hero = false, searchParams }: SearchBarProps & { searchParams: Params }) {
  // Arranca con lo que diga la URL (por ejemplo, en /search?activity=Surf).
  const [activity, setActivity] = useState(() => searchParams.get("activity") ?? "")
  const [activityInput, setActivityInput] = useState(activity)
  // Con ?near= manda la localidad: un departamento o un texto en la misma
  // URL (escrita a mano) no se muestran (la búsqueda tampoco los usa).
  const [department, setDepartment] = useState(() => (searchParams.get("near") ? "" : searchParams.get("department") ?? ""))
  // Texto libre de "Dónde" (buscar por nombre): ?q= en la búsqueda.
  const [query, setQuery] = useState(() => (searchParams.get("near") ? "" : searchParams.get("q") ?? ""))
  // La localidad elegida: el slug va en la URL (?near=) y el nombre se
  // muestra en el campo.
  const [near, setNear] = useState<{ slug: string; name: string } | null>(() => {
    const slug = searchParams.get("near")
    return slug ? { slug, name: "" } : null
  })
  const [departmentInput, setDepartmentInput] = useState(department || query)
  const [openField, setOpenField] = useState<"activity" | "department" | null>(null)
  // highlighted index in dropdown (0 = best match / first item)
  const [highlightedIndex, setHighlightedIndex] = useState(0)

  // Si la URL cambia (otra búsqueda, atrás/adelante), los campos la siguen.
  // Se ajusta durante el render, no en un efecto, para no pintar un cuadro
  // con los valores viejos.
  const paramsKey = searchParams.toString()
  const [shownParams, setShownParams] = useState(paramsKey)
  if (paramsKey !== shownParams) {
    const a = searchParams.get("activity") ?? ""
    const n = searchParams.get("near")
    const d = n ? "" : searchParams.get("department") ?? ""
    const q = n ? "" : searchParams.get("q") ?? ""
    setShownParams(paramsKey)
    setActivity(a)
    setActivityInput(a)
    setDepartment(d)
    setQuery(q)
    setNear(n ? { slug: n, name: near?.slug === n ? near.name : "" } : null)
    setDepartmentInput(d || (n && near?.slug === n ? near.name : "") || q)
    setOpenField(null)
  }

  // Llegando con ?near= en la URL, el nombre de la localidad para el campo.
  const nearSlug = near && !near.name ? near.slug : null
  useEffect(() => {
    if (!nearSlug) return
    let live = true
    getLocality(nearSlug).then(loc => {
      if (!live || !loc) return
      setNear(cur => (cur?.slug === nearSlug ? { slug: nearSlug, name: loc.name } : cur))
    })
    return () => { live = false }
  }, [nearSlug])
  // Lo que se ve en "Dónde" con el campo cerrado.
  const whereValue = department || near?.name || query

  // Cada vez que cambia lo que se escribe o el campo abierto, se resalta la
  // primera opción de la lista filtrada.
  const listKey = `${openField}|${activityInput}|${departmentInput}`
  const [shownList, setShownList] = useState(listKey)
  if (listKey !== shownList) {
    setShownList(listKey)
    setHighlightedIndex(0)
  }
  const router = useRouter()
  const barRef = useRef<HTMLDivElement>(null)
  const activityInputRef = useRef<HTMLInputElement>(null)
  const departmentInputRef = useRef<HTMLInputElement>(null)

  const filteredActivities = activities.filter((a) =>
    normalize(a).includes(normalize(activityInput))
  )
  const filteredDepartments = departments.filter((d) =>
    normalize(d).includes(normalize(departmentInput))
  )

  // Los lugares cuyo nombre coincide con lo escrito. Se guardan con el texto
  // que los pidió: si ya se escribió otra cosa, no se muestran (así no hace
  // falta vaciarlos a mano).
  const typed = normalize(departmentInput)
  const [places, setPlaces] = useState<{ for: string; items: PlaceSuggestion[]; localities: Locality[] }>({ for: "", items: [], localities: [] })
  const wantsPlaces = openField === "department" && typed.length >= SUGGEST_MIN
  useEffect(() => {
    if (!wantsPlaces) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      // Las dos a la vez; si una falla, quedan las otras (y se puede buscar
      // igual por el texto).
      const list = <T,>(path: string) => api.get<T[]>(path, { params: { q: typed }, signal: controller.signal })
        .then(({ data }) => (Array.isArray(data) ? data : []))
        .catch(() => [] as T[])
      Promise.all([list<PlaceSuggestion>("/spots/suggest"), list<Locality>("/localities/suggest")])
        .then(([items, localities]) => { if (!controller.signal.aborted) setPlaces({ for: typed, items, localities }) })
    }, SUGGEST_DELAY_MS)
    return () => { clearTimeout(timer); controller.abort() }
  }, [wantsPlaces, typed])
  const fresh = wantsPlaces && places.for === typed
  const placeSuggestions = fresh ? places.items : []
  // Una localidad que se llama como un departamento (Rocha, Florida) no se
  // repite: el departamento ya está arriba.
  const localitySuggestions = fresh ? places.localities.filter(l => !departments.some(d => normalize(d) === normalize(l.name))) : []
  const exactDepartment = departments.find(d => normalize(d) === typed)
  const exactLocality = localitySuggestions.find(l => normalize(l.name) === typed)
  const whereOptions: WhereOption[] = [
    ...filteredDepartments.map(d => ({ kind: "department" as const, value: d })),
    ...localitySuggestions.map(locality => ({ kind: "locality" as const, locality })),
    ...placeSuggestions.map(place => ({ kind: "place" as const, place })),
    ...(typed.length >= SUGGEST_MIN && !exactDepartment ? [{ kind: "text" as const, value: departmentInput.trim() }] : []),
  ]

  // La localidad que se llama exactamente como lo escrito. Si las
  // sugerencias todavía no llegaron (se escribió rápido y se apretó Enter o
  // Buscar), se pregunta en el momento: antes se buscaba como texto, y
  // "La Pedrera" no traía lo que hay cerca.
  const mustAskLocality = !fresh && typed.length >= SUGGEST_MIN && !exactDepartment
  const findExactLocality = async (): Promise<Locality | undefined> => {
    if (!mustAskLocality) return exactLocality
    try {
      const { data } = await api.get<Locality[]>("/localities/suggest", { params: { q: typed } })
      return (Array.isArray(data) ? data : [])
        .filter(l => !departments.some(d => normalize(d) === normalize(l.name)))
        .find(l => normalize(l.name) === typed)
    } catch {
      return undefined
    }
  }

  const handleSearch = async () => {
    // Lo escrito en "Dónde" sin elegir de la lista: un departamento si es
    // uno, si no se busca ese texto en los nombres.
    // Si es el nombre de una localidad, lo que hay cerca.
    let dept = department
    let q = query
    let nearSlug = near?.slug ?? ""
    if (openField === "department" && typed !== normalize(whereValue)) {
      // Sin esperar si no hace falta preguntar.
      const locality = mustAskLocality ? await findExactLocality() : exactLocality
      dept = exactDepartment ?? ""
      nearSlug = !exactDepartment && locality ? locality.slug : ""
      q = exactDepartment || locality ? "" : departmentInput.trim()
    }
    setOpenField(null)
    onSearch?.()
    const params = new URLSearchParams({ activity, department: dept })
    if (nearSlug) params.set("near", nearSlug)
    if (q) params.set("q", q)
    router.push(`/search?${params.toString()}`)
  }

  const openActivity = () => {
    // Ya abierto (por ejemplo, la X le devuelve el cursor): no reponer lo
    // elegido, que pisaría lo que se acaba de borrar.
    if (openField === "activity") return
    // Keep existing value editable; don't wipe it
    setActivityInput(activity)
    setOpenField("activity")
    setTimeout(() => {
      activityInputRef.current?.focus()
      activityInputRef.current?.select()
    }, 0)
  }

  const openDepartment = () => {
    if (openField === "department") return
    setDepartmentInput(whereValue)
    setOpenField("department")
    setTimeout(() => {
      departmentInputRef.current?.focus()
      departmentInputRef.current?.select()
    }, 0)
  }

  const selectActivity = (a: string) => {
    setActivity(a)
    setActivityInput(a)
    setOpenField(null)
  }

  // La X: borra lo elegido y lo escrito. Si el campo estaba abierto, sigue
  // abierto y con el cursor adentro para escribir otra cosa.
  const clearActivity = (e: ReactMouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setActivity("")
    setActivityInput("")
    if (openField === "activity") activityInputRef.current?.focus()
  }

  const selectWhere = (option: WhereOption) => {
    if (option.kind === "place") {
      // Directo a su página: no hace falta pasar por la búsqueda.
      setOpenField(null)
      onSearch?.()
      router.push(`/spots/${option.place.slug}`)
      return
    }
    if (option.kind === "locality") {
      setDepartment("")
      setQuery("")
      setNear({ slug: option.locality.slug, name: option.locality.name })
      setDepartmentInput(option.locality.name)
      setOpenField(null)
      return
    }
    setDepartment(option.kind === "department" ? option.value : "")
    setQuery(option.kind === "text" ? option.value : "")
    setNear(null)
    setDepartmentInput(option.value)
    setOpenField(null)
  }

  const clearDepartment = (e: ReactMouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDepartment("")
    setQuery("")
    setNear(null)
    setDepartmentInput("")
    if (openField === "department") departmentInputRef.current?.focus()
  }

  // Keyboard handler shared by both inputs
  const handleKeyDown = (e: KeyboardEvent) => {
    const isActivity = openField === "activity"
    const isDepart  = openField === "department"
    if (!isActivity && !isDepart) return

    const count = isActivity ? filteredActivities.length : whereOptions.length

    if (e.key === "ArrowDown") {
      e.preventDefault()
      setHighlightedIndex((prev) => Math.min(prev + 1, count - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setHighlightedIndex((prev) => Math.max(prev - 1, 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      if (count === 0) return
      if (isActivity) { selectActivity(filteredActivities[highlightedIndex]); return }
      const option = whereOptions[highlightedIndex]
      // "Buscar «la pedrera»" porque las localidades todavía no llegaron:
      // si es una, se elige esa.
      if (option?.kind === "text" && mustAskLocality) {
        findExactLocality().then(locality => selectWhere(locality ? { kind: "locality", locality } : option))
        return
      }
      selectWhere(option)
    } else if (e.key === "Escape") {
      setOpenField(null)
    }
  }

  useEffect(() => {
    if (!openField) return
    const handler = (e: MouseEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setOpenField(null)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [openField])

  return (
    <>
      <div className={`search-bar${hero ? " hero" : ""}`} ref={barRef}>

        {/* ── Actividad ── */}
        <div
          className={`search-field ${openField === "activity" ? "is-open" : ""}`}
          onClick={openActivity}
        >
          <div className="search-field-label">Actividad</div>
          <div className="search-field-row">
            <input
              ref={activityInputRef}
              className="search-field-input"
              placeholder="¿Qué querés hacer?"
              value={openField === "activity" ? activityInput : activity}
              onChange={(e) => setActivityInput(e.target.value)}
              onFocus={openActivity}
              onKeyDown={handleKeyDown}
            />
            {/* Siempre que haya algo, también con el campo abierto (antes se
                ocultaba justo al volver a tocarlo). */}
            {(openField === "activity" ? activityInput : activity) && (
              <button type="button" className="clear-btn" aria-label="Borrar actividad" onMouseDown={clearActivity} onClick={e => e.stopPropagation()}>✕</button>
            )}
          </div>

          {openField === "activity" && (
            <div className="search-dropdown">
              <div className="search-dropdown-content">
                {filteredActivities.length > 0 ? (
                  filteredActivities.map((a, i) => (
                    <div
                      key={a}
                      className={`search-dropdown-item
                        ${activity === a ? "selected" : ""}
                        ${i === highlightedIndex ? "highlighted" : ""}
                      `}
                      onMouseEnter={() => setHighlightedIndex(i)}
                      onMouseDown={(e) => { e.preventDefault(); selectActivity(a) }}
                    >
                      {activity === a && (
                        <span style={{ fontSize: 10, color: "var(--primary)" }}>●</span>
                      )}
                      {ACTIVITY_EMOJI[a] ? `${ACTIVITY_EMOJI[a]} ${a}` : a}
                    </div>
                  ))
                ) : (
                  <div className="search-dropdown-empty">
                    Intentá con otra actividad
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="search-divider" />

        {/* ── Dónde: un departamento o un lugar por su nombre ── */}
        <div
          className={`search-field ${openField === "department" ? "is-open" : ""}`}
          onClick={openDepartment}
        >
          <div className="search-field-label">Dónde</div>
          <div className="search-field-row">
            <input
              ref={departmentInputRef}
              className="search-field-input"
              placeholder="Departamento, ciudad o lugar"
              aria-label="Dónde"
              value={openField === "department" ? departmentInput : whereValue}
              onChange={(e) => setDepartmentInput(e.target.value)}
              onFocus={openDepartment}
              onKeyDown={handleKeyDown}
            />
            {(openField === "department" ? departmentInput : whereValue) && (
              <button type="button" className="clear-btn" aria-label="Borrar dónde" onMouseDown={clearDepartment} onClick={e => e.stopPropagation()}>✕</button>
            )}
          </div>

          {openField === "department" && (
            <div className="search-dropdown">
              <div className="search-dropdown-content">
                {whereOptions.length > 0 ? (
                  whereOptions.map((option, i) => {
                    const heading = HEADINGS[option.kind]
                    const first = heading && (i === 0 || whereOptions[i - 1].kind !== option.kind)
                    const className = `search-dropdown-item${i === highlightedIndex ? " highlighted" : ""}${option.kind === "department" && department === option.value ? " selected" : ""}`
                    const key = option.kind === "place" ? `p${option.place.id}` : option.kind === "locality" ? `l-${option.locality.slug}` : `${option.kind}-${option.value}`
                    return (
                      <div key={key}>
                        {first && <div className="search-dropdown-heading">{heading}</div>}
                        <div
                          className={className}
                          onMouseEnter={() => setHighlightedIndex(i)}
                          onMouseDown={(e) => { e.preventDefault(); selectWhere(option) }}
                        >
                          {option.kind === "department" && (
                            <>
                              {department === option.value && <span style={{ fontSize: 10, color: "var(--primary)" }}>●</span>}
                              {option.value}
                            </>
                          )}
                          {option.kind === "locality" && (
                            <span className="search-dropdown-place">
                              <span>📍 {option.locality.name}</span>
                              <span className="search-dropdown-sub">
                                {kindLabel(option.locality.kind)} · {option.locality.department} · lugares cerca
                              </span>
                            </span>
                          )}
                          {option.kind === "place" && (
                            <span className="search-dropdown-place">
                              <span>{option.place.name}</span>
                              <span className="search-dropdown-sub">
                                {[option.place.category, option.place.department].filter(Boolean).join(" · ")}
                              </span>
                            </span>
                          )}
                          {option.kind === "text" && <span>🔎 Buscar «{option.value}»</span>}
                        </div>
                      </div>
                    )
                  })
                ) : (
                  <div className="search-dropdown-empty">
                    Escribí un departamento, una ciudad o el nombre de un lugar
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="search-divider" />

        <button className="search-btn" onClick={handleSearch}>
          Buscar
        </button>

      </div>
    </>
  )
}