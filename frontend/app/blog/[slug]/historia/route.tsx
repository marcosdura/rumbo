import { ImageResponse } from "next/og"
import { categoryLabel } from "@/lib/blog"
import {
  DrawnMap, coverDataUrl, getSharePost, hasDrawnMap, logoDataUrl, shareCacheControl, shareFacts,
} from "@/components/blog/shareImage"

// La imagen de una nota para una historia de Instagram (1080×1920): la
// tapa de fondo, el título, el mapa dibujado (recorridos y puntos
// numerados) y adónde ir a leerla. Solo de las notas publicadas.
// ?descargar=1 la baja como archivo (el botón del editor).
const W = 1080
const H = 1920
const MAP_W = 920
const MAP_H = 470

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const post = await getSharePost(slug)
  if (!post) return new Response("Nota no encontrada", { status: 404 })

  const [cover, logo] = await Promise.all([coverDataUrl(post.cover_image, W, H), logoDataUrl()])
  const hasMap = hasDrawnMap(post)
  const facts = shareFacts(post)
  const titleSize = post.title.length > 60 ? 76 : post.title.length > 36 ? 90 : 104

  const image = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", position: "relative", fontFamily: "sans-serif", color: "#fff", background: "linear-gradient(170deg, #1b4332 0%, #2d6a4f 55%, #40916c 100%)" }}>
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} width={W} height={H} alt="" style={{ position: "absolute", top: 0, left: 0, width: W, height: H, objectFit: "cover" }} />
        )}
        {/* Oscurece arriba y abajo para que el texto se lea sobre cualquier foto. */}
        <div style={{ position: "absolute", top: 0, left: 0, width: W, height: H, display: "flex", background: "linear-gradient(180deg, rgba(10,30,20,0.72) 0%, rgba(10,30,20,0.25) 38%, rgba(10,30,20,0.55) 62%, rgba(10,30,20,0.92) 100%)" }} />

        <div style={{ position: "relative", display: "flex", flexDirection: "column", width: W, height: H, padding: "120px 80px 150px", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 34 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} width={72} height={72} style={{ borderRadius: 18 }} alt="" />
              <span style={{ fontSize: 50, fontWeight: 700 }}>rumbo</span>
              <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: 4, marginLeft: 10, padding: "8px 20px", borderRadius: 999, background: "rgba(255,255,255,0.18)" }}>
                {`BLOG · ${categoryLabel(post.category).toUpperCase()}`}
              </span>
            </div>
            <div style={{ display: "flex", fontSize: titleSize, fontWeight: 700, lineHeight: 1.08, letterSpacing: -1 }}>{post.title}</div>
            {facts && <div style={{ display: "flex", fontSize: 36, color: "#d8f3dc" }}>{facts}</div>}
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 44 }}>
            {hasMap ? <DrawnMap post={post} width={MAP_W} height={MAP_H} legend={6} /> : post.summary && (
              // Sin mapa (un consejo, una lista de equipo): el resumen.
              <div style={{ display: "flex", width: MAP_W, padding: "44px 48px", borderRadius: 36, background: "rgba(244, 241, 232, 0.95)", color: "#1b4332", fontSize: 44, lineHeight: 1.3 }}>
                {post.summary}
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
              <span style={{ fontSize: 44, fontWeight: 700 }}>{hasMap ? "La guía completa, con el mapa" : "Leela completa en el blog"}</span>
              <span style={{ fontSize: 34, color: "#d8f3dc" }}>rumboapp.uy/blog</span>
            </div>
          </div>
        </div>
      </div>
    ),
    { width: W, height: H },
  )
  // Armarla gasta CPU (y baja la tapa de Cloudinary): la CDN la guarda.
  image.headers.set("Cache-Control", shareCacheControl)
  if (new URL(req.url).searchParams.has("descargar")) {
    image.headers.set("Content-Disposition", `attachment; filename="rumbo-historia-${slug}.png"`)
  }
  return image
}
