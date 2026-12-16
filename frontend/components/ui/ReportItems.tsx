// Los datos marcados en un aviso ("Falta un dato" / "Un dato está mal"),
// agrupados por tipo de lugar. En el panel del admin y en el del dueño.
import { itemText, type ReportItem } from "@/lib/spotReport"

export default function ReportItems({ reason, items }: { reason: string; items?: ReportItem[] | null }) {
  if (!items || items.length === 0) return null
  const groups = [...new Set(items.map(i => i.group))]
  const missing = reason === "missing_info"
  return (
    <span style={{ display: "flex", flexDirection: "column", gap: 6, margin: "6px 0" }}>
      {groups.map(g => (
        <span key={g} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted-strong)" }}>{g}:</span>
          {items.filter(i => i.group === g).map(i => (
            <span key={i.key} style={{
              fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 12, overflowWrap: "anywhere",
              background: missing ? "#e8f5ee" : "#fdf0f0", color: missing ? "var(--primary-dark)" : "#7c1d1d",
              border: `1px solid ${missing ? "#b7dfc8" : "#f5c0c0"}`,
            }}>
              {itemText(reason, i)}
            </span>
          ))}
        </span>
      ))}
    </span>
  )
}
