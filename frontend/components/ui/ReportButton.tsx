"use client"

// "Reportar" algo publicado: un spot o una reseña (backend/reports.py). En un
// lugar también se sugiere un cambio, sin que haya un error. Sin sesión pide el login; al enviar solo muestra un
// "gracias" — quien reporta no ve qué decide el admin.
import { useState, type CSSProperties } from "react"
import { useSession } from "next-auth/react"
import ConfirmModal from "@/components/ui/ConfirmModal"
import AuthModal from "@/components/layout/AuthModal"
import { api, ApiError } from "@/lib/api"

export type ReportTargetKind = "spot" | "review"

type Reason = { value: string; label: string }

// Los motivos vienen del backend (una sola lista); se piden una vez.
let reasonsCache: Reason[] | null = null

interface Props {
  targetKind: ReportTargetKind
  targetId: number
  // Para el título del modal: "este lugar", "esta reseña"...
  what: string
  label?: string
  // Lo que se dice al enviarlo.
  sentLabel?: string
  className?: string
  style?: CSSProperties
}

export default function ReportButton({ targetKind, targetId, what, label = "Reportar", sentLabel = "✓ Gracias, lo vamos a revisar", className, style }: Props) {
  const { data: session } = useSession()
  const [open, setOpen] = useState(false)
  const [showAuth, setShowAuth] = useState(false)
  const [reasons, setReasons] = useState<Reason[] | null>(reasonsCache)
  const [reason, setReason] = useState("")
  const [comment, setComment] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const isSpot = targetKind === "spot"
  const suggesting = reason === "suggest_change"
  const needsComment = suggesting || reason === "other"
  const shownReasons = (reasons ?? []).filter(r => isSpot || r.value !== "suggest_change")

  async function openModal() {
    if (!session?.id_token) {
      setShowAuth(true)
      return
    }
    setReason("")
    setComment("")
    setError(null)
    setOpen(true)
    if (!reasonsCache) {
      try {
        const { data } = await api.get<Reason[]>("/reports/reasons")
        reasonsCache = data
        setReasons(data)
      } catch {
        setError("No se pudieron cargar los motivos. Intentá de nuevo.")
      }
    }
  }

  async function send() {
    if (!reason) { setError(isSpot ? "Elegí una opción." : "Elegí un motivo."); return }
    if (suggesting && !comment.trim()) { setError("Contanos qué cambiarías."); return }
    if (reason === "other" && !comment.trim()) { setError("Contanos qué pasa."); return }
    setSending(true)
    setError(null)
    try {
      await api.post("/reports", {
        target_kind: targetKind, target_id: targetId, reason,
        comment: comment.trim() || null,
      }, { token: session?.id_token })
      setOpen(false)
      setSent(true)
    } catch (e) {
      // 409: ya lo reportó; 400: es suyo. El backend manda el texto.
      setError(e instanceof ApiError && e.status !== 422 ? e.message : "No se pudo enviar. Intentá de nuevo.")
    } finally {
      setSending(false)
    }
  }

  if (sent) {
    return <span className={className} style={{ ...style, cursor: "default" }} role="status">{sentLabel}</span>
  }

  return (
    <>
      <button type="button" className={className} style={style} onClick={openModal}>
        {label}
      </button>

      <ConfirmModal
        open={open}
        title={isSpot ? `Sugerir un cambio o avisar un error en ${what}` : `Reportar ${what}`}
        confirmLabel={suggesting ? "Enviar sugerencia" : isSpot ? "Enviar aviso" : "Enviar reporte"}
        confirmVariant={isSpot ? "primary" : "danger"}
        cancelLabel="Cancelar"
        loading={sending}
        loadingLabel="Enviando..."
        error={error}
        onCancel={() => setOpen(false)}
        onConfirm={send}
      >
        <fieldset style={{ border: "none", padding: 0, margin: "14px 0 0", display: "flex", flexDirection: "column", gap: 6 }}>
          <legend style={{ fontSize: 13, color: "#4a4a46", marginBottom: 8 }}>{isSpot ? "¿Qué nos querés contar?" : "¿Qué pasa?"}</legend>
          {shownReasons.map(r => (
            <label key={r.value} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "#1b1b19", cursor: "pointer" }}>
              <input type="radio" name={`report-reason-${targetKind}-${targetId}`} value={r.value}
                checked={reason === r.value} onChange={() => setReason(r.value)} />
              {r.label}
            </label>
          ))}
        </fieldset>
        <label htmlFor={`report-comment-${targetKind}-${targetId}`} style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#4a4a46", margin: "14px 0 6px" }}>
          {suggesting ? "¿Qué cambiarías?" : "Comentario"} {needsComment ? "(obligatorio)" : "(opcional)"}
        </label>
        <textarea
          id={`report-comment-${targetKind}-${targetId}`}
          value={comment}
          onChange={e => setComment(e.target.value)}
          maxLength={500}
          placeholder={suggesting ? "Ej: ahora abre todo el año, sumaron duchas, cambió el precio..." : undefined}
          rows={3}
          className="confirm-modal-input"
          style={{ border: "1px solid var(--border)", resize: "vertical" }}
        />
      </ConfirmModal>

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} reason={isSpot ? "sugerir un cambio o avisar un error" : "reportar"} />}
    </>
  )
}
