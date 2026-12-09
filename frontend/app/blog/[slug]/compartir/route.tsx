import { ImageResponse } from "next/og"
import { categoryLabel } from "@/lib/blog"
import {
  DrawnMap, getSharePost, hasDrawnMap, logoDataUrl, shareCacheControl, shareFacts,
} from "@/components/blog/shareImage"

// La imagen al compartir el link de una nota sin tapa (WhatsApp, redes):
// 1200×630, el título y el mapa dibujado. Con tapa se usa la tapa
// (app/blog/[slug]/page.tsx); antes, sin tapa no salía ninguna propia.
const W = 1200
const H = 630

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const post = await getSharePost(slug)
  if (!post) return new Response("Nota no encontrada", { status: 404 })
  const logo = await logoDataUrl()
  const hasMap = hasDrawnMap(post)
  const facts = shareFacts(post)
  const titleSize = post.title.length > 60 ? 44 : post.title.length > 36 ? 52 : 60

  const image = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", fontFamily: "sans-serif", color: "#fff", background: "linear-gradient(160deg, #1b4332 0%, #2d6a4f 65%, #40916c 100%)", padding: 56, gap: 40 }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} width={52} height={52} style={{ borderRadius: 12 }} alt="" />
            <span style={{ fontSize: 34, fontWeight: 700 }}>rumbo</span>
            <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: 3, marginLeft: 6, padding: "6px 14px", borderRadius: 999, background: "rgba(255,255,255,0.18)" }}>
              {`BLOG · ${categoryLabel(post.category).toUpperCase()}`}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", fontSize: titleSize, fontWeight: 700, lineHeight: 1.1 }}>{post.title}</div>
            {facts && <div style={{ display: "flex", fontSize: 24, color: "#d8f3dc" }}>{facts}</div>}
          </div>
          <span style={{ fontSize: 22, color: "#d8f3dc" }}>rumboapp.uy/blog</span>
        </div>
        {hasMap && <DrawnMap post={post} width={460} height={518} scale={0.6} />}
      </div>
    ),
    { width: W, height: H },
  )
  image.headers.set("Cache-Control", shareCacheControl)
  return image
}
