"use client"

// Los errores y cambios sugeridos del lugar ("Sugerir un cambio o avisar un
// error", en su página):
// lo ve su dueño, que es quien lo puede corregir. Corregido (en Información o
// en Fotos), lo marca y quien avisó se entera (backend/reports.py,
// mark_fixed). Quién avisó no se muestra.
import { useEffect, useState } from "react"
import ReportItems from "@/components/ui/ReportItems"
import { api, ApiError } from "@/lib/api"
import type { ReportItem } from "@/lib/spotReport"

export type ErrorReport = { id: number; reason: string; reason_label: string; comment: string | null; items?: ReportItem[]; created_at: string | null }

export default function ErrorReportsBanner({ spotId, token }: { spotId: number; token: string | undefined }) {
  const [reports, setReports] = useState<ErrorReport[]>([])
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    let live = true
    api.get<ErrorReport[]>(`/spots/${spotId}/error-reports`, { token })
      .then(({ data }) => { if (live) setReports(Array.isArray(data) ? data : []) })
      // Es un extra: sin esto el panel anda igual.
      .catch(() => {})
    return () => { live = false }
  }, [spotId, token])

  async function fixed(report: ErrorReport) {
    setBusy(report.id)
    setError(null)
    try {
      await api.post(`/spots/${spotId}/error-reports/${report.id}/fixed`, {}, { token })
      setReports(prev => prev.filter(r => r.id !== report.id))
    } catch (e) {
      // 409: ya estaba cerrado (lo resolvió el admin): igual sale de la lista.
      if (e instanceof ApiError && e.status === 409) setReports(prev => prev.filter(r => r.id !== report.id))
      else setError("No se pudo marcar. Intentá de nuevo.")
    } finally {
      setBusy(null)
    }
  }

  if (reports.length === 0) return null

  // Que falte un dato no es un error.
  const isSuggestion = (r: ErrorReport) => r.reason === "suggest_change" || r.reason === "missing_info"
  const suggestions = reports.filter(isSuggestion).length
  const n = reports.length
  const title = suggestions === 0 ? (n === 1 ? "Avisaron un error en tu lugar" : `Avisaron ${n} errores en tu lugar`)
    : suggestions === n ? (n === 1 ? "Sugirieron un cambio en tu lugar" : `Sugirieron ${n} cambios en tu lugar`)
    : `Hay ${n} avisos y sugerencias sobre tu lugar`

  return (
    <section aria-labelledby="error-reports-title" style={{
      background: "#fff8e1", border: "1px solid #f2c94c", borderLeft: "4px solid #d99a00",
      borderRadius: 14, padding: "14px 16px", marginBottom: 20,
    }}>
      <p id="error-reports-title" style={{ fontSize: 14, fontWeight: 700, color: "#1b1b19", margin: "0 0 4px" }}>
        ⚑ {title}
      </p>
      <p style={{ fontSize: 13, color: "#5c4a12", margin: "0 0 10px", lineHeight: 1.5 }}>
        Corregilo en <strong>Información</strong> o en <strong>Fotos</strong> y marcalo: a quien avisó le llega que ya está.
      </p>
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        {reports.map(r => (
          <li key={r.id} style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", background: "#fff", borderRadius: 10, padding: "8px 12px" }}>
            <p style={{ flex: 1, minWidth: 180, fontSize: 13, color: "#1b1b19", margin: 0, lineHeight: 1.5 }}>
              <strong>{r.reason_label}</strong>
              <ReportItems reason={r.reason} items={r.items} />
              {r.comment && <>{!r.items?.length && " — "}«{r.comment}»</>}
              {r.created_at && <span style={{ color: "var(--muted-strong)" }}>{r.items?.length && !r.comment ? "" : " · "}{new Date(r.created_at).toLocaleDateString("es-UY")}</span>}
            </p>
            <button type="button" onClick={() => fixed(r)} disabled={busy !== null} className="btn-hover" style={{
              padding: "6px 12px", borderRadius: 10, fontSize: 13, fontWeight: 600, fontFamily: "inherit", cursor: "pointer",
              border: "none", background: "var(--primary)", color: "#fff", opacity: busy === r.id ? 0.6 : 1,
            }}>
              {busy === r.id ? "Guardando..." : isSuggestion(r) ? "✓ Ya lo cambié" : "✓ Ya lo corregí"}
            </button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" style={{ fontSize: 13, color: "var(--danger)", margin: "8px 0 0" }}>{error}</p>}
    </section>
  )
}
