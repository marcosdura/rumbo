"use client"

// "Reportar un problema": algo de la página no anda, no carga o se ve mal
// (backend/routers/bug_reports.py). Con o sin cuenta: el problema puede ser
// justo el de entrar. La página en la que se está y el navegador van solos,
// así no hay que preguntarlos. El admin lo ve en su panel.
import { useState, type CSSProperties, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { getSession } from "next-auth/react"
import ConfirmModal from "@/components/ui/ConfirmModal"
import { api, ApiError } from "@/lib/api"

export const MIN_BUG_TEXT = 10
const MAX_BUG_TEXT = 2000

type Props = {
  children?: ReactNode
  className?: string
  style?: CSSProperties
  // Además de abrir el formulario (por ejemplo, cerrar el menú de donde se tocó).
  onOpen?: () => void
}

// La página como ruta del sitio (sin el dominio): /search?activity=Surf.
export function currentPage(): string {
  return `${window.location.pathname}${window.location.search}`.slice(0, 500)
}

// El formulario, sin el botón (lo abre también "Sugerir un cambio o avisar
// un error" de un lugar).
export function BugReportModal({ onClose }: { onClose: () => void }) {
  // Si quien avisó tiene cuenta (se sabe al enviar): se le avisa cuando esté.
  const [withAccount, setWithAccount] = useState(false)
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  function start() {
    setText("")
    setError(null)
    setSent(false)
  }

  async function send() {
    const description = text.trim()
    if (description.length < MIN_BUG_TEXT) { setError("Contanos un poco más qué pasó, así lo podemos encontrar."); return }
    setSending(true)
    setError(null)
    try {
      // La sesión se pide recién acá: el botón va también donde no hay
      // SessionProvider (el footer de las pantallas de error).
      const session = await getSession().catch(() => null)
      await api.post("/bug-reports", {
        description,
        page: currentPage(),
        user_agent: navigator.userAgent.slice(0, 300),
      }, { token: session?.id_token })
      setWithAccount(!!session?.id_token)
      setSent(true)
    } catch (e) {
      setError(e instanceof ApiError && e.status === 429
        ? "Mandaste varios seguidos. Probá de nuevo en un rato."
        : "No se pudo enviar. Intentá de nuevo.")
    } finally {
      setSending(false)
    }
  }

  const modal = (
    <ConfirmModal
      open
      title={sent ? "¡Gracias por avisar!" : "Reportar un problema"}
      confirmLabel={sent ? "Reportar otro" : "Enviar"}
      cancelLabel={sent ? "Cerrar" : "Cancelar"}
      confirmVariant="primary"
      loading={sending}
      loadingLabel="Enviando..."
      error={error}
      onCancel={onClose}
      onConfirm={sent ? start : send}
    >
      {sent ? (
        <p role="status" style={{ fontSize: 14, color: "#4a4a46", lineHeight: 1.6, margin: "8px 0 0" }}>
          Lo vamos a revisar.{withAccount ? " Cuando esté arreglado te avisamos por acá, en las notificaciones." : ""}
        </p>
      ) : (
        <>
          <p style={{ fontSize: 14, color: "#4a4a46", lineHeight: 1.6, margin: "8px 0 12px", textAlign: "left" }}>
            ¿Algo no anda, no carga o se ve mal? Contanos qué estabas haciendo y qué pasó.
            Ya sabemos en qué página estás.
          </p>
          <label htmlFor="bug-report-text" style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#4a4a46", marginBottom: 6, textAlign: "left" }}>
            ¿Qué pasó?
          </label>
          <textarea
            id="bug-report-text"
            value={text}
            onChange={e => setText(e.target.value)}
            maxLength={MAX_BUG_TEXT}
            rows={4}
            placeholder="Ej.: toqué «Filtros» y no se abrió nada."
            className="confirm-modal-input"
            style={{ border: "1px solid var(--border)", resize: "vertical" }}
          />
        </>
      )}
    </ConfirmModal>
  )

  // Al body: el botón puede estar dentro de algo con transform (las
  // animaciones de entrada), que dejaba el modal recortado adentro.
  return createPortal(modal, document.body)
}

export default function BugReportButton({ children = "🐞 Reportar un problema", className, style, onOpen }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} style={style} onClick={() => { onOpen?.(); setOpen(true) }}>{children}</button>
      {open && <BugReportModal onClose={() => setOpen(false)} />}
    </>
  )
}
