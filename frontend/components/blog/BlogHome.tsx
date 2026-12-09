"use client"

// El inicio del blog. Arriba, una portada como la del inicio de Rumbo, con
// el buscador. Debajo, las categorías como tarjetas para entrar a cada una.
// Sin filtros: "Lo más nuevo" (tres columnas, la destacada primero), una
// sección por categoría (las siguientes de cada una), las zonas y
// "seguinos". Con un filtro o una búsqueda:
// la grilla con lo que coincide, de a PAGE ("Ver más").
//
// Filtrar no vuelve a pedir nada: las notas ya vinieron todas. La categoría
// queda en el link (/blog?categoria=rutas) para compartirla desde Instagram;
// la primera la lee la página en el servidor, así Google y quien entra ven
// las notas sin esperar.
import Link from "next/link"
import { useState } from "react"
import {
  BLOG_CATEGORIES, DIFFICULTIES, filterOptions, filterPosts, regionCounts, splitFeatured,
  type BlogCategory, type BlogSummary, type Difficulty,
} from "@/lib/blog"
import BlogCard from "./BlogCard"
import "./blog.css"

export const PAGE = 12
// Cuántas notas muestra cada sección de categoría.
const PER_SECTION = 3
const INSTAGRAM = "https://www.instagram.com/rumbo.app/"

export default function BlogHome({ posts, initialCategory = null }: { posts: BlogSummary[]; initialCategory?: BlogCategory | null }) {
  const [active, setActive] = useState<BlogCategory | null>(initialCategory)
  const [q, setQ] = useState("")
  const [region, setRegion] = useState<string | null>(null)
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null)
  const [shown, setShown] = useState(PAGE)
  const options = filterOptions(posts)
  const regions = regionCounts(posts)

  const counts = new Map<string, number>()
  for (const p of posts) counts.set(p.category, (counts.get(p.category) ?? 0) + 1)
  const categories = BLOG_CATEGORIES.filter(c => counts.has(c.slug))

  const filtering = !!(active || q.trim() || region || difficulty)
  const visible = filterPosts(posts, { category: active, q, region, difficulty })
  // Lo más nuevo: la destacada primero y las siguientes, en una fila de tres
  // (antes la destacada iba sola en una tarjeta grande).
  const { featured, rest } = splitFeatured(posts)
  const latest = [...(featured ? [featured] : []), ...rest].slice(0, PER_SECTION)
  const afterLatest = rest.filter(p => !latest.includes(p))
  const page = visible.slice(0, shown)

  function choose(slug: BlogCategory | null) {
    setActive(slug)
    setShown(PAGE)
    // Sin navegar: solo el link, para copiarlo y compartirlo.
    window.history.replaceState(window.history.state, "", slug ? `/blog?categoria=${slug}` : "/blog")
    // A los resultados (la sección aparece en el próximo render).
    if (slug) setTimeout(() => document.getElementById("blog-resultados")?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 0)
  }

  function clearAll() {
    setQ("")
    setRegion(null)
    setDifficulty(null)
    choose(null)
  }

  return (
    <div className="blog-home">
      <header className="blog-hero">
        <div className="blog-hero-inner">
          <p className="blog-hero-kicker">Blog de Rumbo</p>
          <h1 className="blog-home-title">Rutas, refugios y consejos para salir al aire libre</h1>
          <p className="blog-home-intro">Guías con mapa para armar tu próxima salida, en Uruguay y más allá.</p>
          {posts.length > 0 && (
            <div className="blog-hero-search" role="search">
              <input
                type="search" className="blog-search-input" value={q} placeholder="Buscar: Lavalleja, refugio, cascada…"
                aria-label="Buscar en el blog" onChange={e => { setQ(e.target.value); setShown(PAGE) }}
              />
            </div>
          )}
          {posts.length > 0 && (
            <p className="blog-hero-stats">
              {posts.length} {posts.length === 1 ? "guía" : "guías"}
              {regions.length > 0 && <> · {regions.length} {regions.length === 1 ? "zona" : "zonas"}</>}
            </p>
          )}
          {/* El buscador de lugares no está en esta página: para volver a Rumbo. */}
          <p className="blog-hero-rumbo">
            ¿Buscás lugares para acampar, caminar o remar? <Link href="/">Explorá Rumbo →</Link>
          </p>
        </div>
      </header>

      <div className="blog-page">
        {posts.length === 0 ? (
          <p className="blog-empty">Muy pronto, las primeras notas. Mientras tanto, seguinos en <a href={INSTAGRAM} target="_blank" rel="noopener noreferrer">Instagram</a>.</p>
        ) : (
          <>
            {categories.length > 1 && (
              <section className="blog-cats" aria-labelledby="blog-cats-title">
                <h2 id="blog-cats-title" className="blog-section-title">Explorá por categoría</h2>
                <div className="blog-cats-grid" role="toolbar" aria-label="Filtrar por categoría">
                  {categories.map(c => (
                    <button
                      key={c.slug}
                      type="button"
                      className={`blog-cat${active === c.slug ? " is-on" : ""}`}
                      aria-pressed={active === c.slug}
                      onClick={() => choose(active === c.slug ? null : c.slug)}
                    >
                      <span className="blog-cat-emoji" aria-hidden="true">{c.emoji}</span>
                      <span className="blog-cat-label">{c.label}</span>
                      <span className="blog-cat-desc">{c.description}</span>
                      <span className="blog-cat-count">{counts.get(c.slug)} {counts.get(c.slug) === 1 ? "guía" : "guías"}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {filtering ? (
              <section id="blog-resultados" className="blog-results" aria-label="Resultados">
                <div className="blog-results-bar">
                  <p className="blog-results-count">
                    {visible.length} {visible.length === 1 ? "guía" : "guías"}
                    {active && <> en <strong>{BLOG_CATEGORIES.find(c => c.slug === active)?.label}</strong></>}
                  </p>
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
                  <button type="button" className="blog-link-btn" onClick={clearAll}>Ver todas</button>
                </div>
                {visible.length === 0 ? (
                  <p className="blog-empty">No hay notas con eso. <button type="button" className="blog-link-btn" onClick={clearAll}>Ver todas</button></p>
                ) : (
                  <div className="blog-grid">
                    {page.map(p => <BlogCard key={p.slug} post={p} />)}
                  </div>
                )}
                {visible.length > shown && (
                  <div className="blog-more">
                    <button type="button" className="blog-chip-btn" onClick={() => setShown(n => n + PAGE)}>
                      Ver más notas ({visible.length - shown})
                    </button>
                  </div>
                )}
              </section>
            ) : (
              <>
                <section className="blog-section blog-latest" aria-labelledby="blog-latest-title">
                  <h2 id="blog-latest-title" className="blog-section-title">Lo más nuevo</h2>
                  <div className="blog-grid">
                    {latest.map((p, i) => <BlogCard key={p.slug} post={p} priority={i === 0} />)}
                  </div>
                </section>

                {/* Una sección por categoría: las siguientes de cada una (sin
                    repetir las de "Lo más nuevo"). */}
                {categories.map(c => {
                  const items = afterLatest.filter(p => p.category === c.slug)
                  if (items.length === 0) return null
                  return (
                    <section key={c.slug} className="blog-section" aria-labelledby={`blog-sec-${c.slug}`}>
                      <div className="blog-section-head">
                        <h2 id={`blog-sec-${c.slug}`} className="blog-section-title"><span aria-hidden="true">{c.emoji}</span> {c.label}</h2>
                        {(counts.get(c.slug) ?? 0) > PER_SECTION && (
                          <button type="button" className="blog-link-btn" onClick={() => choose(c.slug)}>
                            Ver las {counts.get(c.slug)} →
                          </button>
                        )}
                      </div>
                      <div className="blog-grid">
                        {items.slice(0, PER_SECTION).map(p => <BlogCard key={p.slug} post={p} />)}
                      </div>
                    </section>
                  )
                })}

                {regions.length > 1 && (
                  <section className="blog-section" aria-labelledby="blog-zonas">
                    <h2 id="blog-zonas" className="blog-section-title">📍 Por zona</h2>
                    <div className="blog-zones">
                      {regions.map(r => (
                        <button key={r.region} type="button" className="blog-zone" onClick={() => { setRegion(r.region); setShown(PAGE) }}>
                          {r.region} <span>{r.count}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}

            <aside className="blog-follow">
              <div>
                <p className="blog-follow-title">Las guías nuevas, primero en Instagram</p>
                <p className="blog-follow-text">Rutas, refugios y lugares para tu próxima salida, cada semana.</p>
              </div>
              <div className="blog-follow-actions">
                <a className="blog-chip-btn is-primary" href={INSTAGRAM} target="_blank" rel="noopener noreferrer">Seguir a @rumbo.app ↗</a>
                <a className="blog-chip-btn" href="/blog/rss.xml">RSS</a>
              </div>
            </aside>
          </>
        )}
      </div>
    </div>
  )
}
