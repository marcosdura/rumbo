"use client"

// Problemas de la página que avisó la gente ("Reportar un problema", en el
// footer, el menú y la pantalla de error): qué pasó, en qué página y con qué
// navegador. Se marcan resueltos (con una nota opcional, que ve quien avisó
// si tenía cuenta) y se pueden reabrir.
import { useEffect, useState } from "react"
import Pill from "@/components/ui/Pill"
import ConfirmModal from "@/components/ui/ConfirmModal"
import { api, ApiError } from "@/lib/api"
import { label as labelStyle, input as inputStyle } from "@/lib/theme"

export type BugReport = {
  id: number
  description: string
  page: string | null
  user_agent: string | null
  reporter_email: string | null
  status: "open" | "resolved"
  resolution: string | null
  created_at: string | null
  resolved_at: string | null
}

type Lists = { open: BugReport[]; resolved: BugReport[] }

// "Chrome en Android", lo justo para saber dónde probarlo.
export function deviceLabel(ua: string | null): string {
  if (!ua) return "Navegador desconocido"
  const browser = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Otro navegador"
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Windows/.test(ua) ? "Windows"
    : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : null
  return os ? `${browser} en ${os}` : browser
}

const when = (iso: string | null) => iso ? new Date(iso).toLocaleString("es-UY", { dateStyle: "short", timeStyle: "short" }) : ""

export default function BugReportsTab({ token }: { token: string | undefined }) {
  const [lists, setLists] = useState<Lists | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [resolving, setResolving] = useState<BugReport | null>(null)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    let live = true
    api.get<Lists>("/admin/bug-reports", { token })
      .then(({ data }) => { if (live) { setLists(data); setLoadError(null) } })
      .catch(() => { if (live) setLoadError("Error al cargar los problemas.") })
    return () => { live = false }
  }, [token, attempt])

  async function resolve() {
    if (!resolving) return
    setBusy(true)
    setError(null)
    try {
      const { data } = await api.post<BugReport>(`/admin/bug-reports/${resolving.id}/resolve`, { resolution: note.trim() || null }, { token })
      setLists(prev => prev && { open: prev.open.filter(r => r.id !== data.id), resolved: [data, ...prev.resolved] })
      setResolving(null)
    } catch (e) {
      setError(e instanceof ApiError && e.status !== 422 ? e.message : "No se pudo marcar. Intentá de nuevo.")
    } finally {
      setBusy(false)
    }
  }

  async function reopen(report: BugReport) {
    try {
      const { data } = await api.post<BugReport>(`/admin/bug-reports/${report.id}/reopen`, {}, { token })
      setLists(prev => prev && { open: [...prev.open, data], resolved: prev.resolved.filter(r => r.id !== data.id) })
    } catch {
      setAttempt(a => a + 1)
    }
  }

  if (loadError) {
    return (
      <p style={{ color: "var(--danger)", fontSize: 14 }}>
        {loadError}{" "}
        <button className="text-btn" onClick={() => setAttempt(a => a + 1)}>Reintentar</button>
      </p>
    )
  }
  if (!lists) return <p style={{ color: "var(--muted)", fontSize: 14 }}>Cargando...</p>

  const row = (r: BugReport) => (
    <li key={r.id} className="spot-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 8, listStyle: "none" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <p style={{ flex: 1, minWidth: 0, fontSize: 14, color: "#1b1b19", margin: 0, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{r.description}</p>
        {r.status === "open" ? (
          <button className="action-btn-sm" onClick={() => { setNote(""); setError(null); setResolving(r) }}
            style={{ background: "var(--primary)", color: "#fff", border: "none" }}>
            ✓ Resuelto
          </button>
        ) : (
          <button className="action-btn-sm" onClick={() => reopen(r)}
            style={{ background: "#fff", color: "#3d3d3a", border: "1px solid var(--border)" }}>
            Reabrir
          </button>
        )}
      </div>
      <p style={{ fontSize: 12, color: "var(--muted-strong)", margin: 0, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {r.page
          ? <a href={r.page} target="_blank" rel="noopener noreferrer" style={{ color: "var(--primary)" }}>{r.page}</a>
          : <span>Página desconocida</span>}
        <span>· <span title={r.user_agent ?? undefined}>{deviceLabel(r.user_agent)}</span></span>
        <span>· {when(r.created_at)}</span>
        <span>· {r.reporter_email
          ? <a href={`mailto:${r.reporter_email}`} style={{ color: "var(--primary)" }}>{r.reporter_email}</a>
          : "sin cuenta"}</span>
      </p>
      {r.status === "resolved" && (
        <p style={{ fontSize: 12, color: "var(--muted-strong)", margin: 0 }}>
          <Pill variant="green" size="sm">Resuelto {when(r.resolved_at)}</Pill>
          {r.resolution && <> «{r.resolution}»</>}
        </p>
      )}
    </li>
  )

  return (
    <div>
      {lists.open.length === 0
        ? <p style={{ color: "var(--muted)", fontSize: 14 }}>No hay problemas abiertos. 🎉</p>
        : <ul style={{ display: "flex", flexDirection: "column", gap: 10, padding: 0, margin: 0 }}>{lists.open.map(row)}</ul>}

      {lists.resolved.length > 0 && (
        <>
          <h3 style={{ fontSize: 13, fontWeight: 700, color: "var(--muted-strong)", margin: "28px 0 10px" }}>Resueltos hace poco</h3>
          <ul style={{ display: "flex", flexDirection: "column", gap: 10, padding: 0, margin: 0 }}>{lists.resolved.map(row)}</ul>
        </>
      )}

      <ConfirmModal
        open={resolving !== null}
        title="¿Marcar como resuelto?"
        message={resolving?.reporter_email ? "Quien lo avisó recibe una notificación." : "Lo avisó alguien sin cuenta: no hay a quién notificar."}
        confirmLabel="Marcar resuelto"
        confirmVariant="primary"
        loading={busy}
        loadingLabel="Guardando..."
        error={error}
        onCancel={() => setResolving(null)}
        onConfirm={resolve}
      >
        <label htmlFor="bug-resolution" style={{ ...labelStyle, margin: "16px 0 6px" }}>Nota (opcional)</label>
        <textarea id="bug-resolution" value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={2}
          placeholder="Ej.: ya abre bien el panel de filtros." style={{ ...inputStyle, resize: "vertical" }} />
      </ConfirmModal>
    </div>
  )
}
