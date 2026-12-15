"use client"

// Las fotos de un lugar, para el admin: sumar (van directo, esté aprobado o
// no), elegir la principal y borrar. En la sección Fotos y en "Editar".
import { useRef, useState } from "react"
import { uploadImageToCloudinary } from "@/lib/uploadImage"
import { api } from "@/lib/api"
import { refreshPublicPlaces } from "@/lib/placesCache"
import type { AdminSpot } from "./types"

// Igual que SPOT_MAX_PHOTOS del backend.
const MAX_PHOTOS = 10

export interface PhotoActions {
  token: string | undefined
  photoLoading: boolean
  onSetMainPhoto: (spotId: number, publicId: string) => Promise<void>
  onDeletePhotoRequest: (spotId: number, publicId: string) => void
  onSpotsRefreshed: (spots: AdminSpot[]) => void
}

export default function SpotPhotosEditor({ spot, token, photoLoading, onSetMainPhoto, onDeletePhotoRequest, onSpotsRefreshed }: PhotoActions & { spot: AdminSpot }) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const free = Math.max(0, MAX_PHOTOS - spot.images.length)

  async function upload(files: File[]) {
    if (!files.length) return
    if (files.length > free) {
      setError(`Entran ${free} ${free === 1 ? "foto" : "fotos"} más (el máximo es ${MAX_PHOTOS}).`)
      return
    }
    setError(null)
    setUploading(true)
    try {
      const uploaded = await Promise.all(files.map(file => uploadImageToCloudinary(file, { spotId: spot.id })))
      const hasMain = spot.images.some(i => i.is_main)
      const nextOrder = Math.max(-1, ...spot.images.map(i => i.order ?? 0)) + 1
      await Promise.all(uploaded.map(({ publicId }, i) =>
        api.post(`/images/spots/${spot.id}`, undefined, {
          token,
          // Sin principal todavía, la primera que se sube lo es.
          params: { cloudinary_public_id: publicId, is_main: !hasMain && i === 0, order: nextOrder + i },
        })
      ))
    } catch {
      setError("Error al subir fotos. Intentá de nuevo.")
    }
    // También si falló: alguna pudo haber entrado.
    void refreshPublicPlaces()
    await api.get<AdminSpot[]>("/admin/spots", { token }).then(({ data }) => onSpotsRefreshed(data)).catch(() => {})
    setUploading(false)
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        aria-label="Elegir fotos"
        style={{ display: "none" }}
        onChange={e => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ""
          void upload(files)
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading || free === 0}
        style={{ padding: "8px 18px", borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", background: "var(--primary)", color: "#fff", border: "none", marginBottom: 12, opacity: uploading || free === 0 ? 0.6 : 1 }}
      >
        {uploading ? "Subiendo..." : "+ Agregar fotos"}
      </button>

      {error && <p role="alert" style={{ fontSize: 13, color: "var(--danger)", margin: "0 0 12px" }}>{error}</p>}

      <p style={{ fontSize: 13, color: "var(--muted-strong)", marginBottom: 12 }}>
        {spot.images.length} foto{spot.images.length !== 1 ? "s" : ""} · La primera es la principal
      </p>
      <div className="photo-grid">
        {[...spot.images]
          .sort((a, b) => (b.is_main ? 1 : 0) - (a.is_main ? 1 : 0))
          .map(img => (
            <div key={img.cloudinary_public_id} className="photo-card">
              <img
                src={`https://res.cloudinary.com/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/image/upload/w_280,h_200,c_fill/${img.cloudinary_public_id}`}
                alt=""
              />
              {img.is_main && (
                <div style={{ position: "absolute", top: 6, left: 6, background: "var(--primary)", color: "#fff", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6 }}>
                  Principal
                </div>
              )}
              <div style={{ padding: "8px 8px 6px", display: "flex", gap: 5 }}>
                {!img.is_main && (
                  <button
                    type="button"
                    onClick={() => onSetMainPhoto(spot.id, img.cloudinary_public_id)}
                    disabled={photoLoading}
                    style={{ flex: 1, padding: "4px 0", borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", background: "#e8f5ee", color: "var(--primary-dark)", border: "1px solid #b7dfc8" }}
                  >
                    Hacer principal
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Eliminar foto"
                  onClick={() => onDeletePhotoRequest(spot.id, img.cloudinary_public_id)}
                  disabled={photoLoading}
                  style={{ padding: "4px 8px", borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", background: "#fff", color: "var(--danger)", border: "1px solid #fecaca" }}
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
      </div>
    </div>
  )
}
