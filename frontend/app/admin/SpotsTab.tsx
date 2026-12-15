"use client"

import Pill from "@/components/ui/Pill"
import { pill, input } from "@/lib/theme"
import SortMenu from "@/components/ui/SortMenu"

const SORT_BY_OPTIONS = [
  { value: "date_desc", label: "Más recientes primero" },
  { value: "date_asc", label: "Más antiguos primero" },
  { value: "name", label: "Por nombre" },
  { value: "category", label: "Por categoría" },
  { value: "department", label: "Por departamento" },
] as const
import { spotStatus, type AdminSpot, type SortBy, type SpotFilter } from "./types"

interface Props {
  displayed: AdminSpot[]
  pending: number
  rejected: number
  filter: SpotFilter
  setFilter: (f: SpotFilter) => void
  searchSpots: string
  setSearchSpots: (v: string) => void
  sortBy: SortBy
  setSortBy: (v: SortBy) => void
  loadError: string | null
  loading: boolean
  actionLoading: number | null
  onApprove: (id: number, approved: boolean) => Promise<boolean>
  // "Aprobar todos" (los que se ven): la página pide confirmación.
  onApproveAllRequest: (spots: AdminSpot[]) => void
  // "Eliminar todos" (los que se ven): la página pide confirmación.
  onDeleteAllRequest?: (spots: AdminSpot[]) => void
  // "Lugares nuevos" es esta misma lista, fija en pendientes y sin los filtros.
  showFilters?: boolean
  // Rechazar (nuevo) o despublicar (aprobado): pide motivo.
  onRejectRequest: (spot: AdminSpot) => void
  onEdit: (spot: { id: number; name: string; description: string }) => void
  onDeleteRequest: (id: number) => void
  // Los que cargó el admin se editan enteros, en la pantalla del dueño.
  adminEmail?: string | null
}

// Mismas paletas que en el resto del panel.
const STATUS_PILL = {
  approved: { variant: "green", label: "Publicado" },
  pending: { variant: "yellow", label: "Pendiente" },
  rejected: { variant: "red", label: "Rechazado" },
} as const

export default function SpotsTab({
  displayed, pending, rejected, filter, setFilter, searchSpots, setSearchSpots,
  sortBy, setSortBy, loadError, loading, actionLoading, onApprove, onRejectRequest, onEdit, onDeleteRequest,
  onApproveAllRequest, onDeleteAllRequest, showFilters = true, adminEmail,
}: Props) {
  return (
    <div>
      {showFilters && <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {(["pending", "rejected", "approved", "all"] as const).map(f => (
          <button aria-pressed={filter === f} key={f} onClick={() => setFilter(f)} style={pill(filter === f)}>
            {f === "pending" ? `Pendientes (${pending})`
              : f === "rejected" ? `Rechazados (${rejected})`
              : f === "approved" ? "Publicados" : "Todos"}
          </button>
        ))}
      </div>}

      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <input
          type="text"
          placeholder="Buscar por nombre, categoría, departamento..."
          aria-label="Buscar lugares"
          value={searchSpots}
          onChange={e => setSearchSpots(e.target.value)}
          style={{ ...input, flex: 1, minWidth: 200, width: "auto" }}
        />
        <SortMenu label="Ordenar" value={sortBy} options={SORT_BY_OPTIONS} onChange={v => setSortBy(v as SortBy)} />
      </div>

      {filter === "pending" && displayed.length > 1 && (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 10 }}>
          {onDeleteAllRequest && (
            <button
              onClick={() => onDeleteAllRequest(displayed)}
              style={{ padding: "7px 16px", borderRadius: 10, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", background: "#fff", color: "var(--danger)", border: "1px solid #fecaca" }}
            >
              Eliminar todos ({displayed.length})
            </button>
          )}
          <button
            onClick={() => onApproveAllRequest(displayed)}
            style={{ padding: "7px 16px", borderRadius: 10, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", background: "var(--primary)", color: "#fff", border: "none" }}
          >
            Aprobar todos ({displayed.length})
          </button>
        </div>
      )}

      {loadError ? (
        <p style={{ color: "var(--danger)", fontSize: 14 }}>{loadError}</p>
      ) : loading ? (
        <p style={{ color: "var(--muted)", fontSize: 14 }}>Cargando...</p>
      ) : displayed.length === 0 ? (
        <p style={{ color: "var(--muted)", fontSize: 14 }}>No hay spots en esta categoría.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {displayed.map(spot => {
            const mainImage = spot.images?.find(i => i.is_main) || spot.images?.[0]
            return (
              <div key={spot.id} className="spot-row">
                <div style={{ width: 64, height: 50, borderRadius: 10, overflow: "hidden", flexShrink: 0, background: "#f0ede8" }}>
                  {mainImage ? (
                    <img
                      src={`https://res.cloudinary.com/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/image/upload/w_128,h_100,c_fill/${mainImage.cloudinary_public_id}`}
                      alt={spot.name}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>🏔️</div>
                  )}
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 2, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: "#1b1b19" }}>{spot.name}</span>
                    <Pill variant={STATUS_PILL[spotStatus(spot)].variant} size="sm">
                      {STATUS_PILL[spotStatus(spot)].label}
                    </Pill>
                    {spot.suggested_by_visitor && (
                      <Pill variant="beige" size="sm">🎒 Sugerido por un visitante</Pill>
                    )}
                  </div>
                  <p style={{ fontSize: 12, color: "var(--muted-strong)", margin: 0 }}>
                    {spot.category?.name} · {spot.department}
                  </p>
                  <div style={{ display: "flex", gap: 8, marginTop: 3, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 11, color: "var(--muted)" }}>
                      📷 {spot.images?.length ?? 0} foto{spot.images?.length !== 1 ? "s" : ""}
                    </span>
                    <span style={{ fontSize: 11, color: "var(--muted)" }}>
                      ⭐ {spot.review_count ?? 0} reseña{spot.review_count !== 1 ? "s" : ""}
                    </span>
                    {spot.owner_email && (
                      <a href={`mailto:${spot.owner_email}`} style={{ fontSize: 11, color: "var(--primary)", textDecoration: "none" }}>
                        ✉️ {spot.owner_email}
                      </a>
                    )}
                  </div>
                  {spot.rejection_reason && !spot.is_approved && (
                    <p style={{ fontSize: 12, color: "#7c1d1d", margin: "4px 0 0" }}>Motivo: {spot.rejection_reason}</p>
                  )}
                </div>

                <div style={{ display: "flex", gap: 6, flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {!spot.is_approved ? (
                    <button onClick={() => onApprove(spot.id, true)} disabled={actionLoading === spot.id}
                      className="action-btn-sm" style={{ background: "var(--primary)", color: "#fff", border: "none", opacity: actionLoading === spot.id ? 0.6 : 1 }}>
                      Aprobar
                    </button>
                  ) : (
                    <button onClick={() => onRejectRequest(spot)} disabled={actionLoading === spot.id}
                      className="action-btn-sm" style={{ background: "#fff", color: "#3d3d3a", border: "1px solid var(--border)", opacity: actionLoading === spot.id ? 0.6 : 1 }}>
                      Despublicar
                    </button>
                  )}
                  {spotStatus(spot) === "pending" && (
                    <button onClick={() => onRejectRequest(spot)} disabled={actionLoading === spot.id}
                      className="action-btn-sm" style={{ background: "#fff", color: "var(--danger)", border: "1px solid #fecaca", opacity: actionLoading === spot.id ? 0.6 : 1 }}>
                      Rechazar
                    </button>
                  )}
                  {/* Sin publicar, la página pública da 404: va a la vista previa. */}
                  <a href={spot.is_approved && spot.slug ? `/spots/${spot.slug}` : `/dashboard/spots/${spot.id}/vista-previa`} target="_blank" rel="noopener noreferrer"
                    className="action-btn-sm" style={{ background: "#fff", color: "#3d3d3a", border: "1px solid var(--border)", textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
                    Ver
                  </a>
                  <button
                    // El dominio desde el que se navega (rumboapp.uy en producción).
                    onClick={() => navigator.clipboard.writeText(`${window.location.origin}/spots/${spot.slug ?? spot.id}`)}
                    aria-label="Copiar link"
                    className="action-btn-sm"
                    style={{ background: "#fff", color: "#3d3d3a", border: "1px solid var(--border)" }}
                  >
                    🔗
                  </button>
                  {adminEmail && spot.owner_email === adminEmail ? (
                    <a href={`/dashboard/spots/${spot.id}`} className="action-btn-sm"
                      style={{ background: "#fff", color: "#3d3d3a", border: "1px solid var(--border)", textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
                      ✏️ Editar todo
                    </a>
                  ) : <button
                    onClick={() => onEdit({ id: spot.id, name: spot.name, description: spot.description ?? "" })}
                    className="action-btn-sm"
                    style={{ background: "#fff", color: "#3d3d3a", border: "1px solid var(--border)" }}
                  >
                    ✏️ Editar y fotos
                  </button>}
                  <button onClick={() => onDeleteRequest(spot.id)} disabled={actionLoading === spot.id}
                    className="action-btn-sm" style={{ background: "#fff", color: "var(--danger)", border: "1px solid #fecaca", opacity: actionLoading === spot.id ? 0.6 : 1 }}>
                    Eliminar
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
