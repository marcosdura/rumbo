// "Del blog" en el inicio de Rumbo: las últimas guías, con el mismo
// encabezado que las demás secciones. Antes la home no mostraba el blog
// (solo un link en el pie). Sin notas, no se muestra.
import Link from "next/link"
import type { BlogSummary } from "@/lib/blog"
import BlogCard from "./BlogCard"
import "./blog.css"

export default function HomeGuides({ posts }: { posts: BlogSummary[] }) {
  if (posts.length === 0) return null
  return (
    <section className="home-guides" aria-labelledby="home-guides-title">
      <div className="home-guides-head">
        <div>
          <div className="blog-eyebrow">
            <span className="blog-eyebrow-dot" aria-hidden="true" />
            <p>Del blog</p>
          </div>
          <h2 id="home-guides-title" className="home-guides-title">Guías para tu próxima salida</h2>
        </div>
        <Link href="/blog" className="home-guides-all">Ver todas las guías →</Link>
      </div>
      <div className="blog-grid">
        {posts.map(p => <BlogCard key={p.slug} post={p} />)}
      </div>
    </section>
  )
}
