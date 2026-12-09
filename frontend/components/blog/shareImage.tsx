// Lo que comparten las imágenes de una nota (las arma ImageResponse, en el
// servidor): la de historia de Instagram (/blog/<nota>/historia, 1080×1920)
// y la de compartir el link (/blog/<nota>/compartir, 1200×630, para las
// notas sin tapa). La nota, la tapa, el logo y el mapa dibujado.
import { readFile } from "node:fs/promises"
import path from "node:path"
import { api } from "@/lib/api"
import { resolvePoints, trackStats, type BlogPostData } from "@/lib/blog"
import { projector, trackPath, type LatLng } from "@/lib/blogShare"
import { nullIfNotFound } from "@/lib/notFound"

const REVALIDATE = 600
// Cuánto las guarda la CDN (y el navegador): armarlas gasta CPU. Una nota
// editada cambia su imagen a más tardar en este tiempo.
export const SHARE_CACHE_SECONDS = 3600
export const shareCacheControl = `public, max-age=${SHARE_CACHE_SECONDS}, s-maxage=${SHARE_CACHE_SECONDS}, stale-while-revalidate=86400`

const TRACK_COLORS = ["#40916c", "#e9a23b", "#5fa8d3", "#d46a7e"]
const short = (name: string, max = 24) => (name.length > max ? `${name.slice(0, max - 1).trimEnd()}…` : name)

export const getSharePost = (slug: string) =>
  nullIfNotFound(api.get<BlogPostData>(`/blog/posts/${encodeURIComponent(slug)}`, { next: { revalidate: REVALIDATE } }).then(r => r.data))

// La tapa, recortada por Cloudinary al tamaño de la imagen. Como data URL: si
// no se puede bajar (o en local, sin Cloudinary), va el fondo verde y listo.
export async function coverDataUrl(publicId: string | null, width: number, height: number): Promise<string | null> {
  if (!publicId) return null
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
  const url = `https://res.cloudinary.com/${cloud}/image/upload/c_fill,g_auto,w_${width},h_${height},q_auto,f_jpg/${publicId}`
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok || !res.headers.get("content-type")?.startsWith("image/jpeg")) return null
    return `data:image/jpeg;base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`
  } catch {
    return null
  }
}

// favicon-192 y no RumboLogo.png: ese es un JPEG con extensión .png y el
// generador de imágenes no lo lee.
export async function logoDataUrl(): Promise<string> {
  const logo = await readFile(path.join(process.cwd(), "public", "favicon-192.png"))
  return `data:image/png;base64,${logo.toString("base64")}`
}

export const hasDrawnMap = (post: BlogPostData) =>
  resolvePoints(post.map, post.spots).some(p => p.lat != null) || (post.map?.tracks?.length ?? 0) > 0

// "Bariloche · 4 puntos en el mapa · 12,3 km · 700 m de subida" (sin
// flechas: la letra de la imagen no las tiene).
export function shareFacts(post: BlogPostData): string {
  const points = resolvePoints(post.map, post.spots)
  const track = post.map?.tracks?.[0]
  const stats = track
    ? [trackStats(track)[0], track.elevation_gain ? `${track.elevation_gain} m de subida` : null].filter(Boolean).join("  ·  ")
    : null
  return [
    post.region,
    points.length ? `${points.length} ${points.length === 1 ? "punto" : "puntos"} en el mapa` : null,
    stats,
  ].filter(Boolean).join("  ·  ")
}

// El mapa dibujado: recorridos y puntos numerados; con `legend`, los nombres
// debajo (con solo los números el mapa no dice nada). `scale` achica todo
// (1 = la historia).
export function DrawnMap({ post, width, height, legend = 0, scale = 1 }: {
  post: BlogPostData; width: number; height: number; legend?: number; scale?: number
}) {
  const points = resolvePoints(post.map, post.spots).filter(p => p.lat != null && p.lng != null)
  const tracks = post.map?.tracks ?? []
  const all: LatLng[] = [
    ...points.map(p => [p.lat!, p.lng!] as LatLng),
    ...tracks.flatMap(t => t.points.map(([lat, lng]) => [lat, lng] as LatLng)),
  ]
  if (all.length === 0) return null
  const project = projector(all, width, height, 70 * scale)
  const pin = 60 * scale
  const names = points.slice(0, legend)
  return (
    <div style={{ display: "flex", flexDirection: "column", width, borderRadius: 36 * scale, background: "rgba(244, 241, 232, 0.95)", overflow: "hidden" }}>
      <div style={{ display: "flex", position: "relative", width, height }}>
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", top: 0, left: 0 }}>
          {tracks.map((t, i) => (
            <path key={t.id} d={trackPath(t.points.map(([lat, lng]) => [lat, lng] as LatLng), project)}
              fill="none" stroke={TRACK_COLORS[i % TRACK_COLORS.length]} strokeWidth={9 * scale} strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
        {points.map(p => {
          const { x, y } = project([p.lat!, p.lng!])
          return (
            <div key={p.id} style={{
              position: "absolute", left: x - pin / 2, top: y - pin / 2, width: pin, height: pin, borderRadius: pin / 2,
              display: "flex", alignItems: "center", justifyContent: "center",
              background: p.spot ? "#1b4332" : "#ffffff", color: p.spot ? "#ffffff" : "#1b4332",
              border: `${5 * scale}px solid #1b4332`, fontSize: 30 * scale, fontWeight: 700,
            }}>
              {String(p.number)}
            </div>
          )
        })}
      </div>
      {names.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", padding: "8px 40px 32px", rowGap: 14, borderTop: "2px solid rgba(27, 67, 50, 0.12)" }}>
          {names.map(p => (
            <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 14, width: (width - 80) / 2, paddingTop: 16 }}>
              <div style={{
                display: "flex", alignItems: "center", justifyContent: "center", width: 44, height: 44, borderRadius: 22, flexShrink: 0,
                background: p.spot ? "#1b4332" : "#fff", color: p.spot ? "#fff" : "#1b4332", border: "4px solid #1b4332", fontSize: 22, fontWeight: 700,
              }}>{String(p.number)}</div>
              <span style={{ fontSize: 28, color: "#1b4332", fontWeight: 600 }}>{short(p.name)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
