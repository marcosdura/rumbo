"use client"

import { card, input } from "@/lib/theme"
import SpotPhotosEditor, { type PhotoActions } from "./SpotPhotosEditor"
import type { AdminSpot } from "./types"

interface Props extends PhotoActions {
  spots: AdminSpot[]
  searchPhotos: string
  setSearchPhotos: (v: string) => void
  photoSpotId: number | null
  setPhotoSpotId: (id: number | null) => void
}

export default function PhotosTab({
  spots, searchPhotos, setSearchPhotos, photoSpotId, setPhotoSpotId, ...photoActions
}: Props) {
  const selectedSpot = spots.find(s => s.id === photoSpotId) ?? null

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <input
          type="text"
          placeholder="Buscar spot..."
          aria-label="Buscar lugar"
          value={searchPhotos}
          onChange={e => setSearchPhotos(e.target.value)}
          style={{ ...input, maxWidth: 400, marginBottom: 8, display: "block" }}
        />
        <select
          aria-label="Lugar"
          style={{ ...input, maxWidth: 400 }}
          value={photoSpotId ?? ""}
          onChange={e => setPhotoSpotId(Number(e.target.value) || null)}
        >
          <option value="">— Seleccioná un spot —</option>
          {spots
            .filter(s => s.name.toLowerCase().includes(searchPhotos.toLowerCase()))
            .map(s => (
              <option key={s.id} value={s.id}>{s.name} ({s.category?.name})</option>
            ))}
        </select>
      </div>

      {selectedSpot && (
        <div style={{ ...card, padding: 24 }}>
          <SpotPhotosEditor key={selectedSpot.id} spot={selectedSpot} {...photoActions} />
        </div>
      )}
    </div>
  )
}
