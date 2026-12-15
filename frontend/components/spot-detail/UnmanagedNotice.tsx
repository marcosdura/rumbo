// En la página de un lugar sin dueño (ownership.has_owner en el backend: los
// que cargó el admin, playas y lagunas): nadie del lugar mantiene los datos.
// Los sugeridos por un visitante tienen su propio aviso (SuggestedNotice).
export default function UnmanagedNotice() {
  return (
    <div role="note" style={{
      borderRadius: 12, padding: "10px 14px", fontFamily: "var(--font-dm-sans), sans-serif", fontSize: 13,
      marginBottom: 16, lineHeight: 1.4, background: "#fdf6ec", border: "1px solid #f0d9b5", color: "#7a5418",
    }}>
      ⚠️ Este lugar no lo administra su dueño o responsable: la información puede tener errores o estar desactualizada. Confirmala antes de ir.
    </div>
  )
}
