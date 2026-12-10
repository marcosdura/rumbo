"use client"

// Donde irían las fotos, en un lugar que no tiene: lo dice e invita a sumar
// las primeras (backend/item_photos.py, propose_spot_photos). Hace falta una
// cuenta, pasan por revisión y las manda una sola persona por vez: si ya hay
// unas esperando, avisa en vez de ofrecer el botón. El dueño las suma desde
// su panel.
import { useState } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { useSession } from "next-auth/react"
import ConfirmModal from "@/components/ui/ConfirmModal"
import AuthModal from "@/components/layout/AuthModal"
import { api, ApiError } from "@/lib/api"
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, uploadImageToCloudinary } from "@/lib/uploadImage"

// Igual que MAX_SPOT_PROPOSAL del backend.
export const MAX_FIRST_PHOTOS = 5

// "mine": las que esperan son de quien mira; "other": de otra persona.
export type PhotoProposal = "mine" | "other" | null

type Props = {
  spotId: number
  name: string
  proposal: PhotoProposal
  isOwner: boolean
  // Vista previa del dueño o del admin: solo el aviso.
  preview?: boolean
}

const box = {
  display: "flex", flexDirection: "column" as const, alignItems: "center", justifyContent: "center", gap: 10,
  textAlign: "center" as const, minHeight: 220, padding: "28px 20px", borderRadius: 16,
  border: "1.5px dashed #d6d0c4", background: "#faf8f3", fontFamily: "var(--font-dm-sans), sans-serif",
}
const button = {
  padding: "9px 18px", borderRadius: 10, fontSize: 14, fontWeight: 600, fontFamily: "inherit",
  border: "none", background: "var(--primary)", color: "#fff", cursor: "pointer", textDecoration: "none",
}

export default function NoPhotos({ spotId, name, proposal, isOwner, preview = false }: Props) {
  const { data: session } = useSession()
  const token = session?.id_token
  const [showAuth, setShowAuth] = useState(false)
  const [open, setOpen] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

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
    setError(chosen.length > MAX_FIRST_PHOTOS ? `Podés subir hasta ${MAX_FIRST_PHOTOS} fotos.` : null)
    setFiles(chosen.slice(0, MAX_FIRST_PHOTOS))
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
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudieron subir las fotos. Intentá de nuevo.")
      if (e instanceof ApiError && e.status === 401) setShowAuth(true)
    } finally {
      setSending(false)
    }
  }

  let body
  if (preview) {
    body = <p style={text}>Todavía no tiene fotos.</p>
  } else if (isOwner) {
    body = (
      <>
        <p style={text}>Tu lugar todavía no tiene fotos. Con fotos, la gente lo elige mucho más.</p>
        <Link href={`/dashboard/spots/${spotId}`} className="btn-hover" style={button}>Sumar fotos</Link>
      </>
    )
  } else if (sent || proposal === "mine") {
    body = (
      <p role="status" style={{ ...text, color: "#78590a" }}>
        ⏳ ¡Gracias! Tus fotos están en revisión y se publican cuando el equipo de Rumbo las apruebe.
      </p>
    )
  } else if (proposal === "other") {
    body = <p style={text}>Alguien ya mandó fotos de este lugar: están en revisión.</p>
  } else {
    body = (
      <>
        <p style={text}>Este lugar todavía no tiene fotos. ¿Estuviste? Sumá las primeras.</p>
        <button type="button" className="btn-hover" style={button} onClick={start}>＋ Subir fotos</button>
      </>
    )
  }

  // Los modales van al body: el recuadro está dentro de la animación de
  // entrada (fade-up, con transform), que encierra a lo position: fixed y
  // dejaba el modal recortado adentro del recuadro.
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
          Podés subir hasta {MAX_FIRST_PHOTOS} fotos del lugar. Pasan por revisión antes de publicarse;
          mientras tanto nadie más puede mandar otras.
        </p>
        <input type="file" accept="image/*" multiple aria-label="Elegir fotos" onChange={e => pick(e.target.files)} />
        {files.length > 0 && (
          <p style={{ fontSize: 13, color: "var(--muted-strong)", margin: "10px 0 0", textAlign: "left" }}>
            {files.map(f => f.name).join(", ")}
          </p>
        )}
      </ConfirmModal>

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} reason="subir fotos" />}
    </>
  )

  return (
    <section aria-label="Fotos" style={box}>
      <span aria-hidden style={{ fontSize: 34, lineHeight: 1 }}>📷</span>
      {body}
      {(open || showAuth) && createPortal(modals, document.body)}
    </section>
  )
}

const text = { fontSize: 15, color: "var(--muted-strong)", margin: 0, lineHeight: 1.5, maxWidth: 420 }
