"use client"

// "Sugerir un cambio o avisar un error" en un lugar: primero se elige qué
// (falta un dato, un dato está mal, otro problema del lugar, o un problema
// de la página) y, para los datos, se marcan de una lista
// (lib/spotReport.ts) en vez de escribirlos. Se carga recién al abrirlo.
import { useState } from "react"
import ConfirmModal from "@/components/ui/ConfirmModal"
import { api, ApiError } from "@/lib/api"
import { groupsFor, shownLabel, type InfoReason, type ReportField, type ReportGroup, type ReportItem, type ReportSpot } from "@/lib/spotReport"
import "./spot-report.css"

type Step = "menu" | InfoReason | "other"
type Reason = { value: string; label: string }

const TITLES: Record<Step, string> = {
  menu: "¿Qué nos querés contar?",
  missing_info: "¿Qué dato falta?",
  wrong_info: "¿Qué dato está mal?",
  other: "¿Qué problema hay con el lugar?",
}

// Los datos tienen su propia lista; estos dos decían lo mismo en general.
const NOT_OTHER = ["suggest_change", "false_info"]
const MAX_VALUE = 200

type Props = {
  spot: ReportSpot & { id: number }
  token: string | undefined
  onClose: () => void
  onNeedLogin: () => void
  // Abre el formulario de "Reportar un problema" (el del pie de página).
  onPageProblem: () => void
}

export default function SpotReportModal({ spot, token, onClose, onNeedLogin, onPageProblem }: Props) {
  const [step, setStep] = useState<Step>("menu")
  const [reasons, setReasons] = useState<Reason[]>([])
  const [reason, setReason] = useState("")
  const [groups, setGroups] = useState<ReportGroup[]>([])
  const [open, setOpen] = useState<string[]>([])
  // Lo marcado: clave del dato → lo que se escribió o eligió (puede ir vacío).
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [comment, setComment] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const wrong = step === "wrong_info"
  const fieldId = (g: ReportGroup, f: ReportField) => `${g.id}/${f.key}`

  function go(next: Step) {
    if (next !== "menu" && !token) { onNeedLogin(); return }
    setError(null)
    setPicked({})
    setComment("")
    setReason("")
    setSent(false)
    if (next === "missing_info" || next === "wrong_info") {
      const list = groupsFor(next, spot)
      setGroups(list)
      setOpen(list.slice(0, 1).map(g => g.id))
    }
    if (next === "other" && reasons.length === 0) {
      api.get<Reason[]>("/reports/reasons")
        .then(({ data }) => setReasons(data.filter(r => !NOT_OTHER.includes(r.value))))
        .catch(() => setError("No se pudieron cargar las opciones. Intentá de nuevo."))
    }
    setStep(next)
  }

  function toggle(id: string) {
    setError(null)
    setPicked(prev => {
      const next = { ...prev }
      if (id in next) delete next[id]
      else next[id] = ""
      return next
    })
  }

  const items = (): ReportItem[] => groups.flatMap(g => g.fields.filter(f => fieldId(g, f) in picked).map(f => ({
    key: f.key, group: g.label, label: f.label,
    current: f.current?.slice(0, 300) ?? null, value: picked[fieldId(g, f)].trim() || null,
  })))

  async function send() {
    const note = comment.trim()
    const chosen = items()
    if (step === "other") {
      if (!reason) { setError("Elegí una opción."); return }
      if (reason === "other" && !note) { setError("Contanos qué pasa."); return }
    } else if (chosen.length === 0 && !note) {
      setError("Marcá al menos un dato, o escribilo abajo.")
      return
    }
    setSending(true)
    setError(null)
    try {
      await api.post("/reports", {
        target_kind: "spot", target_id: spot.id, reason: step === "other" ? reason : step,
        comment: note || null, ...(step === "other" ? {} : { items: chosen }),
      }, { token })
      setSent(true)
    } catch (e) {
      // 409: ya lo avisó; 400: es suyo. El backend manda el texto.
      setError(e instanceof ApiError && e.status !== 422 ? e.message : "No se pudo enviar. Intentá de nuevo.")
    } finally {
      setSending(false)
    }
  }

  if (sent) {
    return (
      <ConfirmModal open title="¡Gracias por avisar!" confirmLabel="Avisar otra cosa" confirmVariant="primary" cancelLabel="Cerrar"
        onCancel={onClose} onConfirm={() => go("menu")}>
        <p role="status" className="spot-report-help" style={{ margin: 0 }}>Lo vamos a revisar.</p>
      </ConfirmModal>
    )
  }

  const count = (g: ReportGroup) => g.fields.filter(f => fieldId(g, f) in picked).length
  const total = groups.reduce((n, g) => n + count(g), 0)

  // Lo que se completa de un dato marcado: cuál es, o cuál sería el correcto.
  function detail(g: ReportGroup, f: ReportField) {
    const id = fieldId(g, f)
    if (!(id in picked) || f.kind === "service" || (f.kind === "choice" && wrong)) return null
    const set = (v: string) => setPicked(prev => ({ ...prev, [id]: v }))
    if (f.kind === "choice") {
      return (
        <div key={id} role="group" aria-label={f.label}>
          <span className="spot-report-label">{f.label}: ¿cómo es?</span>
          <div className="spot-report-chips">
            {f.options!.map(o => (
              <button key={o} type="button" className="spot-report-chip" aria-pressed={picked[id] === o} onClick={() => set(picked[id] === o ? "" : o)}>{o}</button>
            ))}
          </div>
        </div>
      )
    }
    return (
      <div key={id}>
        <label htmlFor={`spot-report-${id}`} className="spot-report-label">
          {f.label}: {wrong ? "¿cuál es el correcto?" : "¿cuál es?"} <span style={{ fontWeight: 400 }}>(si lo sabés)</span>
        </label>
        <input id={`spot-report-${id}`} type="text" value={picked[id]} maxLength={MAX_VALUE} onChange={e => set(e.target.value)}
          className="confirm-modal-input" style={{ border: "1px solid var(--border)" }} />
      </div>
    )
  }

  function chip(g: ReportGroup, f: ReportField) {
    const id = fieldId(g, f)
    return (
      <button key={id} type="button" className={`spot-report-chip${wrong ? " is-wrong" : ""}`} aria-pressed={id in picked} onClick={() => toggle(id)}>
        {f.emoji && <span aria-hidden>{f.emoji} </span>}
        {wrong ? shownLabel(f) : f.label}
      </button>
    )
  }

  function group(g: ReportGroup) {
    const sections = [...new Set(g.fields.map(f => f.section ?? ""))]
    const details = g.fields.map(f => detail(g, f)).filter(Boolean)
    return (
      <section key={g.id} id={`spot-report-group-${g.id}`} className="spot-report-group" aria-label={g.label}>
        {groups.length > 1 && <h3>{g.emoji} {g.label}</h3>}
        {sections.map(s => (
          <div key={s} className="spot-report-block">
            {s && <p className="spot-report-section">{s}</p>}
            <div className="spot-report-chips">{g.fields.filter(f => (f.section ?? "") === s).map(f => chip(g, f))}</div>
            {/* Lo que se completa va con los que no tienen subtítulo (los
                servicios, que sí tienen, no piden nada). */}
            {!s && details.length > 0 && <div className="spot-report-detail">{details}</div>}
          </div>
        ))}
      </section>
    )
  }

  const textarea = (label: string, placeholder?: string) => (
    <>
      <label htmlFor="spot-report-comment" className="spot-report-label">{label}</label>
      <textarea id="spot-report-comment" value={comment} onChange={e => setComment(e.target.value)} maxLength={500} rows={2}
        placeholder={placeholder} className="confirm-modal-input" style={{ border: "1px solid var(--border)", resize: "vertical" }} />
    </>
  )

  return (
    <ConfirmModal
      open
      wide
      title={TITLES[step]}
      confirmLabel={step === "menu" ? null : total > 0 && step !== "other" ? `Enviar (${total})` : "Enviar"}
      confirmVariant="primary"
      loading={sending}
      loadingLabel="Enviando..."
      error={error}
      onCancel={onClose}
      onConfirm={send}
    >
      {step === "menu" && (
        <div className="spot-report-menu">
          <Option emoji="➕" title="Falta un dato" text="Algo que el lugar tiene y no figura: un servicio, el precio, un contacto." onClick={() => go("missing_info")} />
          <Option emoji="✏️" title="Un dato está mal" text="Algo de lo que dice la página no es así o cambió." onClick={() => go("wrong_info")} />
          <Option emoji="⚠️" title="Hay otro problema con el lugar" text="Cerró, las fotos no son de acá, tiene spam o algo ofensivo." onClick={() => go("other")} />
          <Option emoji="🐞" title="La página no funciona bien" text="Algo no carga, no anda o se ve mal." onClick={onPageProblem} />
        </div>
      )}

      {step !== "menu" && <button type="button" className="spot-report-back" onClick={() => go("menu")}>← Volver a las opciones</button>}

      {step === "other" && (
        <>
          <fieldset className="spot-report-reasons">
            <legend className="spot-report-help">Elegí una opción.</legend>
            {reasons.map(r => (
              <label key={r.value}>
                <input type="radio" name="spot-report-reason" value={r.value} checked={reason === r.value} onChange={() => { setReason(r.value); setError(null) }} />
                {r.label}
              </label>
            ))}
          </fieldset>
          {textarea(`Comentario ${reason === "other" ? "(obligatorio)" : "(opcional)"}`)}
        </>
      )}

      {(step === "missing_info" || step === "wrong_info") && (
        <>
          <p className="spot-report-help">
            {wrong ? "Esto es lo que dice la página. Tocá lo que no es así." : "Esto es lo que todavía no figura. Tocá lo que sepas que tiene."}
          </p>
          {groups.length > 1 && (
            <div className="spot-report-types">
              {groups.map(g => (
                <button key={g.id} type="button" className="spot-report-type" aria-expanded={open.includes(g.id)} aria-controls={`spot-report-group-${g.id}`}
                  onClick={() => setOpen(prev => prev.includes(g.id) ? prev.filter(x => x !== g.id) : [...prev, g.id])}>
                  {g.emoji} {g.label}{count(g) > 0 ? ` · ${count(g)}` : ""}
                </button>
              ))}
            </div>
          )}
          {groups.filter(g => open.includes(g.id)).map(group)}
          {wrong
            ? textarea("¿Algo más que esté mal? (opcional)", "Ej.: la ruta del cerro es más larga de lo que dice.")
            : textarea("¿No está en la lista? Escribilo acá", "Ej.: tiene página web, abre de 9 a 18.")}
        </>
      )}
    </ConfirmModal>
  )
}

function Option({ emoji, title, text, onClick }: { emoji: string; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" className="spot-report-option" onClick={onClick}>
      <span aria-hidden>{emoji}</span>
      <span><strong>{title}</strong><small>{text}</small></span>
    </button>
  )
}
