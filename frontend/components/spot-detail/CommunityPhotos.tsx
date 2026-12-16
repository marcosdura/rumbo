"use client"

// Sumar fotos a un lugar sin dueño (backend/item_photos.py,
// propose_spot_photos): cualquiera con cuenta, hasta completar las 10 del
// lugar, y pasan por revisión. De a una persona por vez: si ya hay unas
// esperando, avisa en vez de ofrecer el botón. A un lugar con dueño no:
// las suma él desde su panel. Al admin, que es el dueño de los que cargó, le
// aparece igual que a todos, pero las suyas se publican en el momento.
//
// Sin fotos va donde iría la galería (un recuadro que lo dice); con fotos,
// una fila debajo de la galería. Con una sola foto, en la compu, va al lado
// de ella como una segunda foto gris (variant "tile").
import { useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { useSession } from "next-auth/react"
import ConfirmModal from "@/components/ui/ConfirmModal"
import AuthModal from "@/components/layout/AuthModal"
import { api, ApiError } from "@/lib/api"
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, uploadImageToCloudinary } from "@/lib/uploadImage"

// Igual que SPOT_MAX_PHOTOS del backend.
export const MAX_SPOT_PHOTOS = 10

// "mine": las que esperan son de quien mira; "other": de otra persona.
export type PhotoProposal = "mine" | "other" | null

type Props = {
  spotId: number
  name: string
  photoCount: number
  // Sin dueño: cualquiera con cuenta le suma fotos.
  openToPhotos: boolean
  proposal: PhotoProposal
  // Cuántas más entran (10 menos las publicadas y las en revisión); null
  // mientras no se sabe.
  slots: number | null
  isOwner: boolean
  isAdmin?: boolean
  // Las del admin ya están publicadas: la página se recarga para mostrarlas.
  onPublished?: () => void
  // Vista previa del dueño o del admin: solo el aviso de que no tiene.
  preview?: boolean
  variant?: "row" | "tile"
}

const box = {
  display: "flex", flexDirection: "column" as const, alignItems: "center", justifyContent: "center", gap: 10,
  textAlign: "center" as const, minHeight: 220, padding: "28px 20px", borderRadius: 16,
  border: "1.5px dashed #d6d0c4", background: "#faf8f3", fontFamily: "var(--font-dm-sans), sans-serif",
}
const row = {
  display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12, flexWrap: "wrap" as const,
  fontFamily: "var(--font-dm-sans), sans-serif",
}
const primary = {
  padding: "9px 18px", borderRadius: 10, fontSize: 14, fontWeight: 600, fontFamily: "inherit",
  border: "none", background: "var(--primary)", color: "#fff", cursor: "pointer", textDecoration: "none",
}
const secondary = {
  padding: "7px 14px", borderRadius: 10, fontSize: 13, fontWeight: 600, fontFamily: "inherit",
  border: "1px solid var(--border)", background: "#fff", color: "var(--primary)", cursor: "pointer", whiteSpace: "nowrap" as const,
}
const text = { fontSize: 15, color: "var(--muted-strong)", margin: 0, lineHeight: 1.5, maxWidth: 420 }
const small = { fontSize: 13, color: "var(--muted-strong)", margin: 0, lineHeight: 1.5 }
const waiting = { color: "#78590a" }

export default function CommunityPhotos({ spotId, name, photoCount, openToPhotos, proposal, slots, isOwner, isAdmin = false, onPublished, preview = false, variant = "row" }: Props) {
  const { data: session } = useSession()
  const token = session?.id_token
  const [showAuth, setShowAuth] = useState(false)
  const [open, setOpen] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const empty = photoCount === 0
  const free = slots ?? MAX_SPOT_PHOTOS - photoCount

  function start() {
    if (!token) { setShowAuth(true); return }
    setFiles([])
    setError(null)
    setOpen(true)
  }

  function pick(list: FileList | null) {
    const chosen = Array.from(list ?? [])
    const bad = chosen.find(f => !ALLOWED_IMAGE_TYPES.includes(f.type) || f.size > MAX_IMAGE_BYTES)
    if (bad) { setError("Solo fotos (JPG, PNG, WEBP o HEIC) de hasta 15 MB."); return }
    setError(chosen.length > free ? `Podés subir hasta ${free} ${free === 1 ? "foto" : "fotos"}.` : null)
    setFiles(chosen.slice(0, free))
  }

  async function send() {
    if (files.length === 0) { setError("Elegí al menos una foto."); return }
    setSending(true)
    setError(null)
    try {
      const uploaded = await Promise.all(files.map(f => uploadImageToCloudinary(f, { spotId })))
      await api.post("/photos", { target: "spot", target_id: spotId, public_ids: uploaded.map(u => u.publicId) }, { token })
      setSent(true)
      setOpen(false)
      if (isAdmin) onPublished?.()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudieron subir las fotos. Intentá de nuevo.")
      if (e instanceof ApiError && e.status === 401) setShowAuth(true)
    } finally {
      setSending(false)
    }
  }

  // Los modales van al body: el recuadro está dentro de la animación de
  // entrada (fade-up, con transform), que encierra a lo position: fixed y
  // dejaba el modal recortado adentro.
  const modals = (
    <>
      <ConfirmModal
        open={open}
        title={`Fotos de ${name}`}
        confirmLabel={files.length > 1 ? `Subir ${files.length} fotos` : "Subir foto"}
        confirmVariant="primary"
        loading={sending}
        loadingLabel="Subiendo..."
        error={error}
        onCancel={() => setOpen(false)}
        onConfirm={send}
      >
        <p style={{ fontSize: 14, color: "#4a4a46", lineHeight: 1.6, margin: "8px 0 12px", textAlign: "left" }}>
          Podés subir hasta {free} {free === 1 ? "foto" : "fotos"} del lugar.{" "}
          {isAdmin ? "Se publican en el momento." : "Pasan por revisión antes de publicarse; mientras tanto nadie más puede mandar otras."}
        </p>
        <input type="file" accept="image/*" multiple={free > 1} aria-label="Elegir fotos" onChange={e => pick(e.target.files)} />
        {files.length > 0 && (
          <p style={{ fontSize: 13, color: "var(--muted-strong)", margin: "10px 0 0", textAlign: "left" }}>
            {files.map(f => f.name).join(", ")}
          </p>
        )}
      </ConfirmModal>
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} reason="subir fotos" />}
    </>
  )
  const portal = (open || showAuth) && createPortal(modals, document.body)

  // La zona gris al lado de la única foto. Siempre ocupa su lugar (sin ella la
  // foto se estira); el "+" va solo si quien mira puede sumar fotos.
  if (variant === "tile") {
    const plus = <><span aria-hidden className="spot-add-photo-plus">+</span>Agregar fotos</>
    const mine = isOwner && !(isAdmin && openToPhotos)
    if (mine && !preview) return <Link href={`/dashboard/spots/${spotId}`} className="spot-add-photo img-zoom">{plus}</Link>
    const reviewing = !isAdmin && (sent || proposal === "mine")
    if (!preview && openToPhotos && !sent && !reviewing && (isAdmin || proposal === null) && free > 0) {
      return (
        <>
          <button type="button" className="spot-add-photo img-zoom" onClick={start}>{plus}</button>
          {portal}
        </>
      )
    }
    return (
      <div className="spot-add-photo" role={sent ? "status" : undefined}>
        {sent && isAdmin ? "✓ Listo, las fotos ya están publicadas."
          : reviewing ? "⏳ ¡Gracias! Tus fotos están en revisión."
          : openToPhotos && proposal === "other" ? "Hay más fotos en revisión."
          : "Por ahora hay una sola foto."}
      </div>
    )
  }

  // Qué se muestra: el texto y, si corresponde, la acción.
  let message: string | null = null
  let action: ReactNode = null
  let status = false
  if (preview || (isOwner && !(isAdmin && openToPhotos))) {
    if (!empty) return null
    message = isOwner ? "Tu lugar todavía no tiene fotos. Con fotos, la gente lo elige mucho más." : "Todavía no tiene fotos."
    if (isOwner && !preview) action = <Link href={`/dashboard/spots/${spotId}`} className="btn-hover" style={primary}>Sumar fotos</Link>
  } else if (!openToPhotos) {
    // Con dueño: las suma él. (Sin fotos no debería pasar: se publican con al menos una.)
    return null
  } else if (sent && isAdmin) {
    status = true
    message = "✓ Listo, las fotos ya están publicadas."
  } else if (sent || (proposal === "mine" && empty && !isAdmin)) {
    // Con fotos, las propias en revisión ya las avisa PendingNotice arriba
    // (recién mandadas, todavía no: por eso `sent`).
    status = true
    message = "⏳ ¡Gracias! Tus fotos están en revisión y se publican cuando el equipo de Rumbo las apruebe."
  } else if (proposal === "mine" && !isAdmin) {
    return null
  } else if (proposal === "other" && !isAdmin) {
    message = "Alguien ya mandó fotos de este lugar: están en revisión."
  } else if (free <= 0) {
    return null
  } else {
    message = empty ? "Este lugar todavía no tiene fotos. ¿Estuviste? Sumá las primeras." : "¿Estuviste? Sumá tus fotos."
    action = (
      <button type="button" className="btn-hover" style={empty ? primary : secondary} onClick={start}>
        ＋ {empty ? "Subir fotos" : "Sumar fotos"}
      </button>
    )
  }

  if (empty) {
    return (
      <section aria-label="Fotos" style={box}>
        <span aria-hidden style={{ fontSize: 34, lineHeight: 1 }}>📷</span>
        <p role={status ? "status" : undefined} style={status && !isAdmin ? { ...text, ...waiting } : text}>{message}</p>
        {action}
        {portal}
      </section>
    )
  }
  return (
    <div style={row}>
      <p role={status ? "status" : undefined} style={status && !isAdmin ? { ...small, ...waiting } : small}>{message}</p>
      {action}
      {portal}
    </div>
  )
}
