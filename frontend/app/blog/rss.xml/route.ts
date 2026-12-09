import { api } from "@/lib/api"
import { categoryLabel, type BlogSummary } from "@/lib/blog"
import { SITE_URL } from "@/lib/site"
import { escapeHtml } from "@/lib/text"

// El feed RSS del blog: para quien sigue blogs con un lector (Feedly,
// Inoreader) y para que otros sitios puedan levantar las notas nuevas. Las
// últimas MAX, de la más nueva a la más vieja. Lo cachea la CDN una hora.
const MAX = 30
// Se arma al pedirlo (lo guarda la CDN, Cache-Control abajo), no en el build:
// ahí el backend nuevo puede no estar desplegado todavía.
export const dynamic = "force-dynamic"

const rfc822 = (iso: string | null) => (iso ? new Date(iso).toUTCString() : new Date().toUTCString())

export async function GET() {
  const posts = await api.get<BlogSummary[]>("/blog/posts", { next: { revalidate: 3600 } })
    .then(r => r.data)
    .catch(() => [] as BlogSummary[])
  const items = posts.slice(0, MAX).map(p => {
    const url = `${SITE_URL}/blog/${encodeURIComponent(p.slug)}`
    return `    <item>
      <title>${escapeHtml(p.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${rfc822(p.published_at)}</pubDate>
      <category>${escapeHtml(categoryLabel(p.category))}</category>
      ${p.summary ? `<description>${escapeHtml(p.summary)}</description>` : ""}
    </item>`
  }).join("\n")
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Blog de Rumbo</title>
    <link>${SITE_URL}/blog</link>
    <atom:link href="${SITE_URL}/blog/rss.xml" rel="self" type="application/rss+xml" />
    <description>Guías con mapa para tu próxima salida: rutas de trekking, travesías de refugios, campings y consejos para acampar.</description>
    <language>es-UY</language>
${items}
  </channel>
</rss>`
  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
    },
  })
}
