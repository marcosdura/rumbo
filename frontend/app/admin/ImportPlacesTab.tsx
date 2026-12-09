"use client"

// Importar lugares de cualquier categoría desde un Excel o un CSV (solo el
// admin). Se sube la planilla y el backend dice, antes de guardar, qué fila
// es nueva, cuál ya existe en Rumbo (se saltea) y qué le falta a cada una
// (backend/place_import.py). Los nuevos quedan en "Lugares nuevos" para
// revisar, salvo que se marque publicarlos ya.
import { useState, type ChangeEvent } from "react"
import { api, ApiError } from "@/lib/api"
import { card } from "@/lib/theme"
import { placeRowsFromMatrix, type PlaceImportResponse, type PlaceRow, type PlaceStatus } from "@/lib/placeImport"
import { parseCsv } from "@/lib/routeImport"

const button = (primary: boolean, disabled = false) => ({
  padding: "9px 18px", borderRadius: 12, fontSize: 13, fontWeight: 600, fontFamily: "inherit",
  cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.5 : 1,
  border: primary ? "1px solid var(--primary)" : "1px solid var(--border)",
  background: primary ? "var(--primary)" : "#fff", color: primary ? "#fff" : "#3d3d3a",
}) as const

const STATUS: Record<PlaceStatus, { label: string; bg: string; color: string }> = {
  nuevo: { label: "Nuevo", bg: "#e3f2e9", color: "#1f5135" },
  existe: { label: "Ya existe: se saltea", bg: "#eceae3", color: "#55534e" },
  error: { label: "Error", bg: "#fde8e8", color: "#9b1c1c" },
}

async function readFile(file: File): Promise<unknown[][]> {
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text())
  // La librería de Excel se baja recién al subir un .xlsx.
  const { readSheet } = await import("read-excel-file/browser")
  return (await readSheet(file)) as unknown[][]
}

const errorText = (e: unknown, fallback: string) =>
  e instanceof ApiError && e.status !== 422 ? e.message : fallback

export default function ImportPlacesTab({ token, onImported }: { token: string | undefined; onImported?: () => void }) {
  const [rows, setRows] = useState<PlaceRow[] | null>(null)
  const [check, setCheck] = useState<PlaceImportResponse | null>(null)
  const [fileName, setFileName] = useState("")
  const [publish, setPublish] = useState(false)
  const [busy, setBusy] = useState<"checking" | "saving" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)

  const send = (data: PlaceRow[], dryRun: boolean) =>
    api.post<PlaceImportResponse>("/admin/spots/import", { rows: data.map(r => r.raw), publish, dry_run: dryRun }, { token })

  async function chooseFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setResult(null); setError(null); setRows(null); setCheck(null); setFileName(file.name)
    let parsed: { rows: PlaceRow[]; error?: string }
    try {
      parsed = placeRowsFromMatrix(await readFile(file))
    } catch {
      setError("No se pudo leer el archivo. Tiene que ser un Excel (.xlsx) o un CSV.")
      return
    }
    if (parsed.error) { setError(parsed.error); return }
    setRows(parsed.rows)
    setBusy("checking")
    try {
      const { data } = await send(parsed.rows, true)
      setCheck(data)
    } catch (err) {
      setError(errorText(err, "No se pudo revisar la planilla. Intentá de nuevo."))
    }
    setBusy(null)
  }

  async function importRows() {
    if (!rows || !check || check.counts.error > 0 || check.counts.nuevo === 0) return
    setBusy("saving"); setError(null)
    try {
      const { data } = await send(rows, false)
      if (data.counts.error > 0) {
        // Cambió algo entre la revisión y ahora (otro lugar con ese nombre).
        setCheck(data)
        setError("Al importar aparecieron errores: revisá la tabla.")
      } else {
        const skipped = data.counts.existe
        setResult(
          `Listo: ${data.created} lugar${data.created === 1 ? "" : "es"} nuevo${data.created === 1 ? "" : "s"}` +
          (publish ? ", publicados." : ", en «Lugares nuevos» para revisar.") +
          (skipped === 1 ? " 1 ya existía y no se tocó." : skipped > 1 ? ` ${skipped} ya existían y no se tocaron.` : ""),
        )
        setRows(null); setCheck(null); setFileName("")
        onImported?.()
      }
    } catch (err) {
      setError(errorText(err, "No se pudo importar. Revisá la planilla e intentá de nuevo."))
    }
    setBusy(null)
  }

  const counts = check?.counts
  const canImport = !!counts && counts.error === 0 && counts.nuevo > 0 && !busy

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ ...card, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <p style={{ fontSize: 13, color: "var(--muted-strong)", margin: 0, lineHeight: 1.6 }}>
          Subí un Excel (.xlsx, como lo baja Google Sheets con Archivo → Descargar) o un CSV, un lugar por fila.
          Obligatorias: <strong>Nombre</strong>, <strong>Categoría</strong> (Camping, Glamping, Trekking, Escalada, Surf, Kayak o Motorhome)
          y <strong>Departamento</strong>. Opcionales: Descripción, Latitud, Longitud, Otras actividades (separadas por coma), Precio,
          Email, Instagram, WhatsApp, Mascotas, Reserva y Señal (sí / no), Acceso (público / privado), Temporada desde y hasta (mes, 1 a 12) y Fuente (link).
          Un lugar que ya está en Rumbo (mismo nombre) se saltea: no se pisa nada.
        </p>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
          <input type="checkbox" checked={publish} onChange={e => setPublish(e.target.checked)} />
          Publicarlos ya (si no, quedan en «Lugares nuevos» para revisarlos uno por uno)
        </label>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <label style={button(true, !!busy)}>
            📄 Subir planilla
            <input type="file" accept=".xlsx,.csv" onChange={chooseFile} disabled={!!busy} style={{ display: "none" }} aria-label="Subir planilla de lugares" />
          </label>
          <a href="/lugares-ejemplo.xlsx" download style={{ ...button(false), textDecoration: "none" }}>Descargar planilla de ejemplo</a>
          {fileName && <span style={{ fontSize: 12, color: "var(--muted)" }}>{fileName}</span>}
          {busy === "checking" && <span style={{ fontSize: 12, color: "var(--muted)" }}>Revisando…</span>}
        </div>
        {error && <p role="alert" style={{ color: "var(--danger)", fontSize: 13, margin: 0 }}>{error}</p>}
        {result && <p role="status" style={{ color: "#1f5135", background: "#e3f2e9", borderRadius: 10, padding: "8px 12px", fontSize: 13, fontWeight: 600, margin: 0 }}>{result}</p>}
      </div>

      {check && rows && (
        <div style={{ ...card, padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: "#1b1b19", margin: 0 }}>
              {rows.length} lugares: {counts!.nuevo} nuevos, {counts!.existe} ya existen{counts!.error ? `, ${counts!.error} con errores` : ""}
            </p>
            <button type="button" onClick={importRows} disabled={!canImport} style={button(true, !canImport)}>
              {busy === "saving" ? "Importando..."
                : counts!.error ? "Corregí los errores para importar"
                  : counts!.nuevo === 0 ? "No hay lugares nuevos"
                    : `Importar ${counts!.nuevo} lugar${counts!.nuevo === 1 ? "" : "es"}`}
            </button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--muted)", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  {["Fila", "Nombre", "Categoría", "Departamento", "Estado"].map(h => <th key={h} style={{ padding: "6px 8px", borderBottom: "1px solid var(--border)" }}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {check.rows.map(r => {
                  const st = STATUS[r.status]
                  return (
                    <tr key={r.row} style={{ borderBottom: "1px solid #f0ede6", verticalAlign: "top" }}>
                      <td style={{ padding: "8px", color: "var(--muted)" }}>{rows[r.row]?.line}</td>
                      <td style={{ padding: "8px", fontWeight: 600 }}>{r.name || "—"}</td>
                      <td style={{ padding: "8px" }}>{r.category ?? "—"}</td>
                      <td style={{ padding: "8px" }}>{r.department ?? "—"}</td>
                      <td style={{ padding: "8px" }}>
                        <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: st.bg, color: st.color }}>{st.label}</span>
                        {r.errors.map(e => <span key={e} style={{ display: "block", fontSize: 11, color: "#9b1c1c", marginTop: 2 }}>{e}</span>)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
