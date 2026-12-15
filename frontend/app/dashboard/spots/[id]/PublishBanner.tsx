"use client"

// El admin, en un lugar suyo sin publicar: lo corrige acá mismo y lo publica.
// Con cambios sin guardar no deja: se publicaría la versión anterior.
export default function PublishBanner({ dirty, publishing, error, onPublish }: {
  dirty: boolean
  publishing: boolean
  error: string | null
  onPublish: () => void
}) {
  return (
    <div style={{ background: "#eef7f1", border: "1px solid #b7dfc8", borderRadius: 14, padding: "14px 16px", marginBottom: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <p style={{ flex: 1, minWidth: 220, fontSize: 13, color: "#1f5135", margin: 0, lineHeight: 1.5 }}>
          <strong>Todavía no está publicado.</strong>{" "}
          {dirty ? "Guardá los cambios antes de publicarlo." : "Corregí lo que haga falta y publicalo."}
        </p>
        <button type="button" onClick={onPublish} disabled={dirty || publishing} style={{
          padding: "9px 18px", borderRadius: 10, fontSize: 14, fontWeight: 600, fontFamily: "inherit", border: "none",
          background: "var(--primary)", color: "#fff", cursor: dirty || publishing ? "not-allowed" : "pointer", opacity: dirty || publishing ? 0.6 : 1,
        }}>
          {publishing ? "Publicando..." : "Publicar lugar"}
        </button>
      </div>
      {error && <p role="alert" style={{ fontSize: 13, color: "var(--danger)", margin: "8px 0 0" }}>{error}</p>}
    </div>
  )
}
