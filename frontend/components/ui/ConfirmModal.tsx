"use client"

import { useId, useRef, useState, type ReactNode } from "react"
import { useModalA11y } from "@/lib/useModalA11y"

// Modal de confirmación genérico, mismo estilo visual que el modal de
// "eliminar cuenta" en profile/page.tsx (overlay + card + botones).
//
// Por defecto no pide escribir nada: esa fricción extra es para acciones
// irreversibles de cuenta/spot, no para algo liviano como borrar una review.
// Para esos casos está `confirmPhrase`: cuando viene, el modal muestra el
// campo y deshabilita el botón hasta que el texto coincida — es el patrón que
// usaba el DeleteConfirmModal propio del panel admin, que este componente
// reemplaza.
type Props = {
  open: boolean
  title: string
  message?: string
  // null: sin botón de confirmar (un menú de opciones).
  confirmLabel?: string | null
  cancelLabel?: string
  confirmPhrase?: string
  error?: string | null
  loading?: boolean
  loadingLabel?: string
  // "danger" (rojo) para borrar; "primary" (verde) para confirmar algo que
  // no destruye nada, como guardar con aviso de revisión.
  confirmVariant?: "danger" | "primary"
  // Más ancho y con el contenido desplazable (los botones quedan siempre a
  // la vista): para formularios largos.
  wide?: boolean
  // Contenido extra debajo de message, para cuando un texto plano no alcanza.
  children?: ReactNode
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Eliminar",
  cancelLabel = "Cancelar",
  confirmPhrase,
  error,
  loading = false,
  loadingLabel = "Eliminando...",
  confirmVariant = "danger",
  wide = false,
  children,
  onConfirm,
  onCancel,
}: Props) {
  const [typed, setTyped] = useState("")
  const phraseId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  // El foco inicial va al campo de "CONFIRMAR" cuando lo hay; si no, el hook
  // enfoca el primer elemento del panel.
  const panelRef = useModalA11y(open, onCancel, confirmPhrase ? inputRef : undefined)

  // Al abrir, campo vacío: no arrastrar lo escrito en una confirmación
  // anterior. Se ajusta durante el render (no en un efecto) para que no se
  // vea ni un cuadro con el texto viejo.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setTyped("")
  }

  if (!open) return null

  const phraseOk = !confirmPhrase || typed === confirmPhrase
  const confirmDisabled = loading || !phraseOk

  return (
    <div className="confirm-modal-overlay" onClick={onCancel}>
      <style>{`
        .confirm-modal-overlay {
          position: fixed; inset: 0; z-index: 1000;
          background: rgba(0,0,0,0.45);
          display: flex; align-items: center; justify-content: center;
          padding: 16px;
        }
        .confirm-modal {
          background: #f5f4f0; border: 1px solid var(--border); border-radius: 20px;
          box-shadow: 0 8px 40px rgba(0,0,0,0.18);
          padding: 26px; width: 100%; max-width: 400px;
          font-family: var(--font-dm-sans), sans-serif;
        }
        .confirm-modal.wide { max-width: 600px; max-height: calc(100dvh - 32px); display: flex; flex-direction: column; box-sizing: border-box; }
        .confirm-modal.wide .confirm-modal-body { overflow-y: auto; min-height: 0; margin: 0 -26px; padding: 0 26px; overscroll-behavior: contain; }
        .confirm-modal-input {
          width: 100%; box-sizing: border-box;
          padding: 10px 14px; border-radius: 10px;
          font-family: var(--font-dm-sans), sans-serif; font-size: 14px;
          outline: none; background: #fff;
          transition: border-color 0.15s;
        }
        .confirm-modal-cancel-btn {
          padding: 11px 20px; border-radius: 12px;
          border: 1px solid var(--border); background: #fff;
          font-family: var(--font-dm-sans), sans-serif; font-size: 14px; font-weight: 500;
          cursor: pointer; color: #3d3d3a;
          transition: background 0.15s;
        }
        .confirm-modal-cancel-btn:hover { background: #f7f5f0; }
        .confirm-modal-confirm-btn {
          padding: 11px 20px; border-radius: 12px; border: none;
          font-family: var(--font-dm-sans), sans-serif; font-size: 14px; font-weight: 500;
          cursor: pointer; background: var(--danger); color: #fff;
          transition: opacity 0.15s, background 0.15s;
        }
        .confirm-modal-confirm-btn.primary { background: var(--primary); }
        .confirm-modal-confirm-btn:disabled { cursor: not-allowed; opacity: 0.7; }
      `}</style>

      <div
        ref={panelRef}
        className={`confirm-modal${wide ? " wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-modal-title" style={{ fontFamily: "var(--font-dm-sans), sans-serif", fontSize: 20, fontWeight: 700, color: "#1b1b19", margin: "0 0 10px" }}>
          {title}
        </h2>

        {message && (
          <p style={{ fontSize: 14, color: "#4a4a46", lineHeight: 1.6, margin: 0 }}>
            {message}
          </p>
        )}

        {wide ? <div className="confirm-modal-body">{children}</div> : children}

        {confirmPhrase && (
          <>
            <label htmlFor={phraseId} style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#4a4a46", margin: "16px 0 6px" }}>
              Para confirmar, escribí{" "}
              <span style={{ fontWeight: 700, color: "var(--danger)" }}>{confirmPhrase}</span>
              {" "}en el campo de abajo
            </label>
            <input
              id={phraseId}
              ref={inputRef}
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={confirmPhrase}
              className="confirm-modal-input"
              style={{
                border: typed.length > 0 && typed !== confirmPhrase
                  ? "1px solid var(--danger)"
                  : "1px solid var(--border)",
              }}
            />
          </>
        )}

        {error && (
          <p style={{ fontSize: 13, color: "var(--danger)", margin: "12px 0 0" }}>{error}</p>
        )}

        <div style={{ display: "flex", gap: 10, marginTop: 22, justifyContent: "flex-end" }}>
          <button className="confirm-modal-cancel-btn" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </button>
          {confirmLabel !== null && <button
            className={`confirm-modal-confirm-btn${confirmVariant === "primary" ? " primary" : ""}`}
            onClick={onConfirm}
            disabled={confirmDisabled}
            style={phraseOk ? undefined : { background: "#d1cdc7", color: "var(--muted)" }}
          >
            {loading ? loadingLabel : confirmLabel}
          </button>}
        </div>
      </div>
    </div>
  )
}
