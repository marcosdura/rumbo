"use client"

import { useState, type ReactNode } from "react"
import { label as labelStyle, input as inputStyle } from "@/lib/theme"
import { useModalA11y } from "@/lib/useModalA11y"
import { ApiError } from "@/lib/api"

interface EditingSpot { id: number; name: string; description: string }

interface Props {
  editingSpot: EditingSpot | null
  setEditingSpot: (updater: (prev: EditingSpot | null) => EditingSpot | null) => void
  onCancel: () => void
  // Si falla, tira el error: el modal queda abierto y lo muestra.
  onSave: () => Promise<void>
  // Las fotos del lugar (SpotPhotosEditor): se guardan solas, sin "Guardar".
  photos?: ReactNode
  // Hay otro modal encima (borrar una foto): Escape y Tab son de ese.
  paused?: boolean
}

export function saveErrorMessage(e: unknown): string {
  // El 422 trae el detalle de validación como lista, no como texto.
  return e instanceof ApiError && e.status !== 422 ? e.message : "No se pudo guardar. Intentá de nuevo."
}

// Modal de formulario — no puede usar ConfirmModal (ese es para confirmar,
// no para editar), pero sí el mismo lenguaje visual: overlay 0.45, card
// #f5f4f0 con borde, título en negrita, botones a la derecha, cierra al
// clickear afuera.
export default function EditSpotModal({ editingSpot, setEditingSpot, onCancel, onSave, photos, paused = false }: Props) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const panelRef = useModalA11y(editingSpot !== null && !paused, onCancel)

  // Otro spot (o el mismo reabierto): sin el error del intento anterior.
  const editingId = editingSpot?.id ?? null
  const [shownId, setShownId] = useState(editingId)
  if (editingId !== shownId) {
    setShownId(editingId)
    setError(null)
  }

  if (editingSpot === null) return null

  const nameEmpty = editingSpot.name.trim() === ""

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await onSave()
    } catch (e) {
      setError(saveErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="edit-modal-overlay" onClick={onCancel}>
      <style>{`
        .edit-modal-overlay {
          position: fixed; inset: 0; z-index: 1000;
          background: rgba(0,0,0,0.45);
          display: flex; align-items: center; justify-content: center;
          padding: 16px;
        }
        .edit-modal {
          background: #f5f4f0; border: 1px solid var(--border); border-radius: 20px;
          box-shadow: 0 8px 40px rgba(0,0,0,0.18);
          padding: 26px; width: 100%; max-width: 560px; box-sizing: border-box;
          max-height: calc(100dvh - 32px); overflow-y: auto;
          font-family: var(--font-dm-sans), sans-serif;
        }
        .edit-modal-cancel-btn {
          padding: 11px 20px; border-radius: 12px;
          border: 1px solid var(--border); background: #fff;
          font-family: var(--font-dm-sans), sans-serif; font-size: 14px; font-weight: 500;
          cursor: pointer; color: #3d3d3a;
          transition: background 0.15s;
        }
        .edit-modal-cancel-btn:hover { background: #f7f5f0; }
        .edit-modal-save-btn {
          padding: 11px 20px; border-radius: 12px; border: none;
          font-family: var(--font-dm-sans), sans-serif; font-size: 14px; font-weight: 500;
          cursor: pointer; background: var(--primary); color: #fff;
          transition: opacity 0.15s;
        }
        .edit-modal-save-btn:disabled { cursor: not-allowed; opacity: 0.7; }
      `}</style>

      <div
        ref={panelRef}
        className="edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-spot-modal-title"
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
      >
        <h2 id="edit-spot-modal-title" style={{ fontFamily: "var(--font-dm-sans), sans-serif", fontSize: 20, fontWeight: 700, color: "#1b1b19", margin: "0 0 18px" }}>
          Editar spot
        </h2>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label htmlFor="edit-spot-nombre" style={labelStyle}>Nombre</label>
            <input
              id="edit-spot-nombre"
              value={editingSpot.name}
              onChange={e => setEditingSpot(prev => prev ? { ...prev, name: e.target.value } : null)}
              style={inputStyle}
            />
          </div>
          <div>
            <label htmlFor="edit-spot-descripcion" style={labelStyle}>Descripción</label>
            <textarea
              id="edit-spot-descripcion"
              value={editingSpot.description}
              onChange={e => setEditingSpot(prev => prev ? { ...prev, description: e.target.value } : null)}
              rows={4}
              style={{ ...inputStyle, resize: "vertical" }}
            />
          </div>
          {photos && (
            <div role="group" aria-labelledby="edit-spot-fotos">
              <p id="edit-spot-fotos" style={labelStyle}>Fotos (se guardan al subirlas)</p>
              {photos}
            </div>
          )}
        </div>

        {nameEmpty && (
          <p style={{ fontSize: 13, color: "var(--danger)", margin: "12px 0 0" }}>El nombre no puede quedar vacío.</p>
        )}
        {error && (
          <p role="alert" style={{ fontSize: 13, color: "var(--danger)", margin: "12px 0 0" }}>{error}</p>
        )}

        <div style={{ display: "flex", gap: 10, marginTop: 22, justifyContent: "flex-end" }}>
          <button className="edit-modal-cancel-btn" onClick={onCancel} disabled={saving}>Cancelar</button>
          <button className="edit-modal-save-btn" onClick={save} disabled={saving || nameEmpty}>
            {saving ? "Guardando..." : "Guardar"}
          </button>
        </div>
      </div>
    </div>
  )
}
