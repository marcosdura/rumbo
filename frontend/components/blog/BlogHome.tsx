"use client"

// El inicio del blog: la nota destacada arriba, los filtros por categoría y
// la grilla con el resto. Filtrar no vuelve a pedir nada: las notas ya
// vinieron todas. La categoría queda en el link (/blog?categoria=rutas)
// para poder compartirla desde Instagram; la primera la lee la página en el
// servidor, así Google y quien entra ven las notas sin esperar. Con varias
// notas aparecen buscar y filtrar por zona y dificultad, y se muestran de a
// PAGE ("Ver más").
import { useState } from "react"
import {
  BLOG_CATEGORIES, DIFFICULTIES, filterOptions, filterPosts, splitFeatured,
  type BlogCategory, type BlogSummary, type Difficulty,
} from "@/lib/blog"
import BlogCard from "./BlogCard"
import "./blog.css"

export const PAGE = 12
// Desde cuántas notas aparece el buscador.
const SEARCH_FROM = 4

export default function BlogHome({ posts, initialCategory = null }: { posts: BlogSummary[]; initialCategory?: BlogCategory | null }) {
  const [active, setActive] = useState<BlogCategory | null>(initialCategory)
  const [q, setQ] = useState("")
  const [region, setRegion] = useState<string | null>(null)
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null)
  const [shown, setShown] = useState(PAGE)
  const options = filterOptions(posts)

  const counts = new Map<string, number>()
  for (const p of posts) counts.set(p.category, (counts.get(p.category) ?? 0) + 1)
  const categories = BLOG_CATEGORIES.filter(c => counts.has(c.slug))

  const filtering = !!(active || q.trim() || region || difficulty)
  const visible = filterPosts(posts, { category: active, q, region, difficulty })
  // Con un filtro puesto no hay destacada: todas iguales.
  const { featured, rest } = filtering ? { featured: null, rest: visible } : splitFeatured(visible)
  const page = rest.slice(0, shown)

  function choose(slug: BlogCategory | null) {
    setActive(slug)
    setShown(PAGE)
    // Sin navegar: solo el link, para copiarlo y compartirlo.
    window.history.replaceState(window.history.state, "", slug ? `/blog?categoria=${slug}` : "/blog")
  }

  return (
    <div className="blog-page blog-home">
      <header className="blog-home-header">
        {/* Como /lugares: el subtítulo con el puntito y el título. */}
        <div className="blog-eyebrow">
          <span className="blog-eyebrow-dot" aria-hidden="true" />
          <p>Blog de Rumbo</p>
        </div>
        <h1 className="blog-home-title">Rutas, refugios y consejos para salir al aire libre</h1>
        <p className="blog-home-intro">Guías con mapa para armar tu próxima salida, en Uruguay y más allá.</p>
      </header>

      {categories.length > 1 && (
        <div className="blog-filters" role="toolbar" aria-label="Filtrar por categoría">
          <button type="button" className={`blog-filter${active ? "" : " is-on"}`} aria-pressed={!active} onClick={() => choose(null)}>
            Todas <span>{posts.length}</span>
          </button>
          {categories.map(c => (
            <button
              key={c.slug}
              type="button"
              className={`blog-filter${active === c.slug ? " is-on" : ""}`}
              aria-pressed={active === c.slug}
              onClick={() => choose(c.slug)}
            >
              {c.emoji} {c.label} <span>{counts.get(c.slug)}</span>
            </button>
          ))}
        </div>
      )}

      {posts.length >= SEARCH_FROM && (
        <div className="blog-search" role="search">
          <input
            type="search" className="blog-search-input" value={q} placeholder="Buscar: Lavalleja, refugio, cascada…"
            aria-label="Buscar en el blog" onChange={e => { setQ(e.target.value); setShown(PAGE) }}
          />
          {options.regions.length > 1 && (
            <select className="blog-search-select" aria-label="Zona" value={region ?? ""} onChange={e => { setRegion(e.target.value || null); setShown(PAGE) }}>
              <option value="">Todas las zonas</option>
              {options.regions.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          )}
          {options.difficulties.length > 1 && (
            <select className="blog-search-select" aria-label="Dificultad" value={difficulty ?? ""} onChange={e => { setDifficulty((e.target.value || null) as Difficulty | null); setShown(PAGE) }}>
              <option value="">Cualquier dificultad</option>
              {options.difficulties.map(d => <option key={d} value={d}>{DIFFICULTIES[d]}</option>)}
            </select>
          )}
        </div>
      )}

      {posts.length > 0 && filtering && visible.length === 0 && (
        <p className="blog-empty">No hay notas con eso. <button type="button" className="blog-link-btn" onClick={() => { setQ(""); setRegion(null); setDifficulty(null); choose(null) }}>Ver todas</button></p>
      )}

      {posts.length === 0 ? (
        <p className="blog-empty">Muy pronto, las primeras notas. Mientras tanto, seguinos en <a href="https://www.instagram.com/rumbo.app/" target="_blank" rel="noopener noreferrer">Instagram</a>.</p>
      ) : (
        <>
          {featured && <BlogCard post={featured} featured priority />}
          {page.length > 0 && (
            <div className="blog-grid">
              {page.map(p => <BlogCard key={p.slug} post={p} />)}
            </div>
          )}
          {rest.length > shown && (
            <div className="blog-more">
              <button type="button" className="blog-chip-btn" onClick={() => setShown(n => n + PAGE)}>
                Ver más notas ({rest.length - shown})
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
