"use client"

import { s, MONTHS } from "./styles"
import TriStateToggle from "@/components/agregar-lugar/ui/TriStateToggle"
import { PRACTICAL_FIELDS, type PracticalKey } from "@/lib/practicalInfo"
import type { PriceMode } from "./changes"
import type { AdminFields } from "./useSpotForm"
import { CATEGORIES, DEPARTMENTS } from "@/components/agregar-lugar/constants"
import dynamic from "next/dynamic"

// El mismo mapa (con "pegar link de Google Maps") que agregar lugar.
const LocationPicker = dynamic(() => import("@/components/forms/LocationPicker"), { ssr: false })

interface Props {
  editName: string; setEditName: (v: string) => void
  editDescription: string; setEditDescription: (v: string) => void
  editEmail: string; setEditEmail: (v: string) => void
  editWhatsapp: string; setEditWhatsapp: (v: string) => void
  editInstagram: string; setEditInstagram: (v: string) => void
  editPrice: string; setEditPrice: (v: string) => void
  editSeasonType: "all_year" | "seasonal"; setEditSeasonType: (v: "all_year" | "seasonal") => void
  editSeasonStart: string; setEditSeasonStart: (v: string) => void
  editSeasonEnd: string; setEditSeasonEnd: (v: string) => void
  editIsPublic: boolean | null; setEditIsPublic: (v: boolean) => void
  editPublicTransport: string | null; setEditPublicTransport: (updater: (prev: string | null) => string | null) => void
  // Mascotas, reserva y señal: se aplican al instante.
  editPractical: Record<PracticalKey, boolean | null>; setEditPractical: (key: PracticalKey, v: boolean | null) => void
  // Departamento y categorías: solo si quien edita es el admin.
  editAdmin?: AdminFields | null; setEditAdmin?: (change: Partial<AdminFields>) => void
  // Con un pedido de cambio pendiente, nombre y descripción quedan bloqueados
  // y muestran el valor que está en revisión.
  lockSensitive: boolean
  pendingName?: string
  pendingDescription?: string
  // El spot está aprobado: cambiar nombre o descripción pasa por revisión.
  sensitiveReviewed: boolean
  // Dónde va el precio (changes.priceMode).
  priceMode: PriceMode
  // Ubicación: la de hoy, la nueva elegida (o null) y la que está en revisión.
  location: [number | null, number | null]
  newLocation: [number, number] | null
  setNewLocation: (v: [number, number] | null) => void
  pendingLocation?: [number, number]
}

function PendingHint({ value }: { value: string }) {
  return (
    <p style={{ fontSize: 12, color: "#78590a", margin: "6px 0 0", lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
      ⏳ En revisión: «{value}»
    </p>
  )
}

export default function InfoTab({
  editName, setEditName, editDescription, setEditDescription,
  editEmail, setEditEmail, editWhatsapp, setEditWhatsapp, editInstagram, setEditInstagram,
  editPrice, setEditPrice, editSeasonType, setEditSeasonType, editSeasonStart, setEditSeasonStart,
  editSeasonEnd, setEditSeasonEnd, editIsPublic, setEditIsPublic, editPublicTransport, setEditPublicTransport,
  editPractical, setEditPractical, lockSensitive, pendingName, pendingDescription, sensitiveReviewed, priceMode,
  location, newLocation, setNewLocation, pendingLocation, editAdmin, setEditAdmin,
}: Props) {
  const shown = newLocation ?? pendingLocation ?? location
  const lockedInput = lockSensitive ? { opacity: 0.6, cursor: "not-allowed" } : {}
  return (
    <div style={{ ...s.card, padding: 24 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

        {sensitiveReviewed && !lockSensitive && !editAdmin && (
          <p style={{ fontSize: 12, color: "var(--muted-strong)", margin: 0, lineHeight: 1.5 }}>
            Los cambios de nombre, descripción y fotos nuevas pasan por revisión antes de publicarse. El resto se actualiza al instante.
          </p>
        )}

        <div>
          <label htmlFor="info-nombre" style={s.label}>Nombre</label>
          <input id="info-nombre" value={editName} onChange={e => setEditName(e.target.value)} disabled={lockSensitive} style={{ ...s.input, ...lockedInput }} />
          {pendingName !== undefined && <PendingHint value={pendingName} />}
        </div>

        <div>
          <label htmlFor="info-descripcion" style={s.label}>Descripción</label>
          <textarea id="info-descripcion" value={editDescription} onChange={e => setEditDescription(e.target.value)} disabled={lockSensitive} rows={5} style={{ ...s.input, resize: "vertical", ...lockedInput }} />
          {pendingDescription !== undefined && <PendingHint value={pendingDescription} />}
        </div>

        {editAdmin && setEditAdmin && (
          <div style={{ borderTop: "1px solid #ede9e1", paddingTop: 16, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label htmlFor="info-departamento" style={s.label}>Departamento</label>
                <select id="info-departamento" value={editAdmin.department} onChange={e => setEditAdmin({ department: e.target.value })} style={s.input}>
                  {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="info-categoria" style={s.label}>Categoría principal</label>
                <select id="info-categoria" value={editAdmin.category} style={s.input}
                  onChange={e => setEditAdmin({ category: e.target.value, activities: editAdmin.activities.filter(a => a !== e.target.value) })}>
                  {CATEGORIES.map(c => <option key={c.name} value={c.name}>{c.label}</option>)}
                </select>
              </div>
            </div>
            <div role="group" aria-labelledby="info-actividades">
              <p id="info-actividades" style={s.label}>Otras actividades del lugar</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {CATEGORIES.filter(c => c.name !== editAdmin.category).map(c => {
                  const on = editAdmin.activities.includes(c.name)
                  return (
                    <button key={c.name} type="button" aria-pressed={on} style={s.pill(on)}
                      onClick={() => setEditAdmin({ activities: on ? editAdmin.activities.filter(a => a !== c.name) : [...editAdmin.activities, c.name] })}>
                      {c.emoji} {c.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* Separador */}
        <div style={{ borderTop: "1px solid #ede9e1", paddingTop: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--primary)", margin: "0 0 12px" }}>Contacto</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <label htmlFor="info-email" style={s.label}>Email</label>
              <input id="info-email" value={editEmail} onChange={e => setEditEmail(e.target.value)} style={s.input} type="email" placeholder="email@ejemplo.com" />
            </div>
            <div>
              <label htmlFor="info-whatsapp" style={s.label}>WhatsApp</label>
              <input id="info-whatsapp" value={editWhatsapp} onChange={e => setEditWhatsapp(e.target.value)} style={s.input} placeholder="+598 99 000 000" />
            </div>
            <div>
              <label htmlFor="info-instagram" style={s.label}>Instagram</label>
              <input id="info-instagram" value={editInstagram} onChange={e => setEditInstagram(e.target.value)} style={s.input} placeholder="@usuario" />
            </div>
          </div>
        </div>

        {/* Precio y temporada */}
        <div style={{ borderTop: "1px solid #ede9e1", paddingTop: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--primary)", margin: "0 0 12px" }}>
            {priceMode === "own" || priceMode === "from" ? "Precio y temporada" : "Temporada"}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {priceMode === "own" && (
              <div>
                <label htmlFor="info-precio" style={s.label}>Precio por noche (UYU) — poné 0 si es gratis</label>
                <input id="info-precio" value={editPrice} onChange={e => setEditPrice(e.target.value)} style={s.input} type="number" min={0} placeholder="0" />
              </div>
            )}
            {priceMode === "from" && (
              <div>
                <label htmlFor="info-precio" style={s.label}>Precio desde (UYU) — lo más barato que ofrecen; 0 si es gratis</label>
                <input id="info-precio" value={editPrice} onChange={e => setEditPrice(e.target.value)} style={s.input} type="number" min={0} placeholder="0" />
              </div>
            )}
            {priceMode === "glamping" && (
              <p style={{ fontSize: 12, color: "var(--muted-strong)", margin: 0, lineHeight: 1.5 }}>
                El precio por noche va en cada alojamiento (pestaña de alojamiento); la card muestra el más barato.
              </p>
            )}
            <div role="group" aria-labelledby="info-temporada">
              <p id="info-temporada" style={s.label}>Temporada</p>
              <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                {([
                  { value: "all_year", label: "🗓️ Todo el año" },
                  { value: "seasonal", label: "📅 Temporada específica" },
                ] as { value: "all_year" | "seasonal"; label: string }[]).map(opt => (
                  <button key={opt.value} type="button" aria-pressed={editSeasonType === opt.value} onClick={() => setEditSeasonType(opt.value)} style={s.pill(editSeasonType === opt.value)}>
                    {opt.label}
                  </button>
                ))}
              </div>
              {editSeasonType === "seasonal" && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label htmlFor="info-desde" style={s.label}>Desde</label>
                    <select id="info-desde" value={editSeasonStart} onChange={e => setEditSeasonStart(e.target.value)} style={s.input}>
                      <option value="">Mes...</option>
                      {MONTHS.map((m, i) => <option key={i+1} value={String(i+1)}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="info-hasta" style={s.label}>Hasta</label>
                    <select id="info-hasta" value={editSeasonEnd} onChange={e => setEditSeasonEnd(e.target.value)} style={s.input}>
                      <option value="">Mes...</option>
                      {MONTHS.map((m, i) => <option key={i+1} value={String(i+1)}>{m}</option>)}
                    </select>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Ubicación: antes solo la cambiaba el admin y el dueño no podía pedirlo. */}
        <div style={{ borderTop: "1px solid #ede9e1", paddingTop: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--primary)", margin: "0 0 6px" }}>Ubicación</p>
          <p style={{ fontSize: 12, color: "var(--muted-strong)", margin: "0 0 10px", lineHeight: 1.5 }}>
            {sensitiveReviewed && !editAdmin
              ? "Si el pin quedó mal, marcalo en el mapa (o pegá un link de Google Maps). El cambio pasa por revisión."
              : "Marcá el lugar en el mapa o pegá un link de Google Maps."}
          </p>
          {pendingLocation ? (
            <p style={{ fontSize: 12, color: "#78590a", margin: "0 0 8px" }}>⏳ Hay un cambio de ubicación en revisión.</p>
          ) : (
            // Sin alto fijo: además del mapa trae el título y el campo del link.
            <LocationPicker lat={shown[0]} lng={shown[1]} onLocationSelect={(lat, lng) => setNewLocation([lat, lng])} />
          )}
          {newLocation && (
            <p role="status" style={{ fontSize: 12, color: "var(--primary)", margin: "8px 0 0" }}>
              📍 Nueva ubicación elegida. Se manda al guardar.{" "}
              <button type="button" onClick={() => setNewLocation(null)} style={{ fontSize: 12, background: "none", border: "none", color: "var(--muted)", textDecoration: "underline", cursor: "pointer", padding: 0, fontFamily: "inherit" }}>
                Deshacer
              </button>
            </p>
          )}
        </div>

        {/* Acceso */}
        <div style={{ borderTop: "1px solid #ede9e1", paddingTop: 16 }}>
          <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--primary)", margin: "0 0 12px" }}>Acceso</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div role="group" aria-labelledby="info-publico">
              <p id="info-publico" style={s.label}>¿El lugar es público o privado?</p>
              <div style={{ display: "flex", gap: 8 }}>
                {([
                  { value: true, label: "🏛️ Público" },
                  { value: false, label: "🔒 Privado" },
                ] as { value: boolean; label: string }[]).map(opt => (
                  <button key={String(opt.value)} type="button" aria-pressed={editIsPublic === opt.value} onClick={() => setEditIsPublic(opt.value)} style={s.pill(editIsPublic === opt.value)}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div role="group" aria-labelledby="info-transporte">
              <p id="info-transporte" style={s.label}>¿Accesible en transporte público?</p>
              <div style={{ display: "flex", gap: 8 }}>
                {([
                  { value: "si", label: "✅ Sí" },
                  { value: "no", label: "❌ No" },
                  { value: "nose", label: "🤷 No sé" },
                ] as { value: string; label: string }[]).map(opt => (
                  <button key={opt.value} type="button" aria-pressed={editPublicTransport === opt.value} onClick={() => setEditPublicTransport(prev => prev === opt.value ? null : opt.value)} style={s.pill(editPublicTransport === opt.value)}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            {PRACTICAL_FIELDS.map(f => (
              <div key={f.key} role="group" aria-labelledby={`info-${f.key}`}>
                <p id={`info-${f.key}`} style={s.label}>{f.emoji} {f.question}</p>
                <TriStateToggle value={editPractical[f.key]} onChange={v => setEditPractical(f.key, v)} />
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  )
}
