import type { Metadata } from "next"
import { notFound } from "next/navigation"
import BlogArticle from "@/components/blog/BlogArticle"
import Footer from "@/components/layout/Footer"
import Navbar from "@/components/layout/Navbar"
import { api } from "@/lib/api"
import type { BlogPostData } from "@/lib/blog"
import { nullIfNotFound } from "@/lib/notFound"
import { privateMetadata } from "@/lib/seo"

// Un borrador (o una nota programada) por su link de vista previa: para
// mostrarla antes de publicarla, sin entrar al admin. Fuera de Google y sin
// caché: siempre la versión de ahora.
export const metadata: Metadata = privateMetadata("Vista previa")

type Props = { params: Promise<{ token: string }> }

export default async function BlogPreviewPage({ params }: Props) {
  const { token } = await params
  const post = await nullIfNotFound(
    api.get<BlogPostData & { status: string }>(`/blog/preview/${encodeURIComponent(token)}`, { cache: "no-store" }).then(r => r.data),
  )
  if (!post) notFound()
  return (
    <>
      <Navbar />
      <main id="contenido">
        <p role="status" style={{ maxWidth: 760, margin: "16px auto 0", padding: "10px 14px", borderRadius: 12, background: "#fff8e6", border: "1px solid #fde68a", color: "#6b4e06", fontSize: 13 }}>
          👁 Vista previa: esta nota {post.status === "published" ? "está programada y" : "todavía"} no se ve en el blog.
        </p>
        <BlogArticle post={post} preview />
      </main>
      <Footer />
    </>
  )
}
