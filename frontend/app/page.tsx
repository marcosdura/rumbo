import Link from "next/link"
import { Fragment } from "react"
import type { Metadata } from "next"
import JsonLd from "@/components/seo/JsonLd"
import { SITE_JSON_LD } from "@/lib/seo"
import Footer from "@/components/layout/Footer"
import Navbar from "@/components/layout/Navbar"
import HeroHeader from "@/components/layout/HeroHeader"
import SpotSection from "@/components/spots/SpotSection"
import SearchBar from "@/components/spots/SearchBar"
import ActivityPills from "@/components/spots/ActivityPills"
import AddPlaceInvite from "@/components/spots/AddPlaceInvite"
import HomeGuides from "@/components/blog/HomeGuides"
import ReloadButton from "@/components/ui/ReloadButton"
import { api } from "@/lib/api"
import { placesCache } from "@/lib/placesCache"
import { heroTagline, type HomeData } from "@/lib/home"
import type { BlogSummary } from "@/lib/blog"

// Se arma en el servidor (antes se pedía todo desde el navegador: Google
// veía la página sin lugares y el usuario un esqueleto de carga). Las
// colecciones rotan por día, así que alcanza con regenerarla cada 10 min.
const REVALIDATE_SECONDS = 600

// La invitación a sumar lugares va después de esta cantidad de secciones.
const INVITE_AFTER = 2

// Si el backend falla al regenerarla, se tira el error: Next sigue sirviendo
// la última home buena (con un null quedaba guardado el error 10 minutos).
// En el build no: un backend caído no tiene que frenar el deploy.
async function loadHome(): Promise<HomeData | null> {
  try {
    const { data } = await api.get<HomeData>("/home", placesCache(REVALIDATE_SECONDS))
    return data
  } catch (e) {
    if (process.env.NEXT_PHASE === "phase-production-build") return null
    throw e
  }
}

// Las últimas guías del blog ("Del blog"). Si el blog falla, la home sale
// igual, sin esa sección.
const GUIDES = 3
async function loadGuides(): Promise<BlogSummary[]> {
  try {
    const { data } = await api.get<BlogSummary[]>("/blog/posts", { next: { revalidate: REVALIDATE_SECONDS } })
    return Array.isArray(data) ? data.slice(0, GUIDES) : []
  } catch {
    return []
  }
}

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { url: "/" },
}

export default async function Home() {
  const [data, guides] = await Promise.all([loadHome(), loadGuides()])
  const sections = data?.sections ?? []

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#f5f4f0" }}>
      <JsonLd data={SITE_JSON_LD} />
      {/* Navbar: fixed en home, oculto hasta que el hero salga del viewport */}
      <Navbar />

      {/* Hero — scrollea con la página */}
      <header id="hero-section" style={{ background: "linear-gradient(160deg, var(--primary-dark) 0%, var(--primary) 65%, #40916c 100%)", position: "relative", zIndex: 20, padding: "0 0 28px", textAlign: "center" }}>
        {/* La misma barra que el Navbar (con su propio margen): no salta al
            venir de otra página ni cuando aparece el Navbar fijo. */}
        <HeroHeader />
        <div style={{ padding: "16px 24px 0" }}>

        <p className="fade-up fade-up-1" style={{
          fontFamily: "var(--font-dm-sans), sans-serif",
          color: "#95d5b2",
          fontSize: 13,
          fontWeight: 600,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          marginBottom: 14,
        }}>Uruguay al natural</p>

        <h1 className="fade-up fade-up-2" style={{
          fontFamily: "var(--font-dm-sans), sans-serif",
          color: "#fff",
          fontSize: "clamp(32px, 5vw, 52px)",
          fontWeight: 700,
          lineHeight: 1.15,
          marginBottom: 12,
          letterSpacing: "-0.02em",
        }}>Encontrá tu próxima aventura</h1>

        <p className="fade-up fade-up-2" style={{
          fontFamily: "var(--font-dm-sans), sans-serif",
          color: "#b7e4c7",
          fontSize: "clamp(15px, 2vw, 18px)",
          fontWeight: 300,
          marginBottom: 40,
        }}>{heroTagline(data?.stats ?? null)}</p>

        {/* Por encima de la invitación de abajo: las dos animan (fade-up) y la
            que viene después en la página tapaba las listas del buscador. */}
        <div className="fade-up fade-up-3" style={{ display: "flex", justifyContent: "center", position: "relative", zIndex: 2 }}>
          <SearchBar hero />
        </div>

        {/* Accesos por actividad: pills que se deslizan de costado. */}
        <div className="fade-up fade-up-3">
          <ActivityPills />
        </div>

        {/* Invitación a sumar un lugar, con el mismo botón de la barra. */}
        <div className="fade-up fade-up-4 hero-invite">
          <span>¿Conocés un lugar que no está?</span>
          <Link href="/agregar-lugar" className="hero-invite-btn">＋ Agregar lugar</Link>
        </div>
        </div>
      </header>

      <div style={{ flex: 1, fontFamily: "var(--font-dm-sans), sans-serif" }}>
        <main id="contenido" style={{ maxWidth: 1400, margin: "0 auto", padding: "0px 24px 64px" }}>

          {data === null ? (
            <div style={{ textAlign: "center", padding: "64px 24px" }}>
              <p style={{ color: "var(--danger)", fontSize: 14, marginBottom: 16 }}>No pudimos cargar los lugares.</p>
              <ReloadButton style={{
                fontFamily: "inherit", fontSize: 13, fontWeight: 600, color: "var(--primary)", background: "#fff",
                border: "1px solid var(--primary)", borderRadius: 10, padding: "10px 20px", cursor: "pointer",
              }}>
                Reintentar
              </ReloadButton>
            </div>
          ) : (
            <>
              {sections.map((section, i) => (
                <Fragment key={section.key}>
                  <SpotSection
                    label={section.label}
                    title={section.title}
                    count={section.total}
                    spots={section.spots}
                    href={section.href}
                    loading={false}
                    eager={i === 0}
                  />
                  {i === INVITE_AFTER - 1 && <><AddPlaceInvite /><HomeGuides posts={guides} /></>}
                </Fragment>
              ))}
              {sections.length < INVITE_AFTER && <><AddPlaceInvite /><HomeGuides posts={guides} /></>}
            </>
          )}

        </main>
        <Footer />
      </div>
    </div>
  )
}
