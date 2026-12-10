"use client"
import { SessionProvider, useSession, signOut } from "next-auth/react"
import { useEffect } from "react"
import { useFavoritesStore } from "@/store/favoritesStore"
import { useSavedGuidesStore } from "@/store/savedGuidesStore"
import { trackEvent } from "@/lib/analytics"
import { api } from "@/lib/api"
import { takePendingAction } from "@/lib/pendingAction"

const FATAL_AUTH_ERRORS = ["RefreshTokenError", "NoRefreshToken", "UserNotFound", "SignupError"]

function AuthErrorHandler() {
  const { data: session } = useSession()
  useEffect(() => {
    if (session?.error && FATAL_AUTH_ERRORS.includes(session.error)) {
      // Log para poder distinguir en consola/monitoreo qué causa disparó el
      // logout: NoRefreshToken/RefreshTokenError = sesión sin refresh_token
      // (login previo a soportarlo, requiere volver a loguearse) vs.
      // UserNotFound/SignupError = problema del lado del usuario/backend.
      console.warn(`Cerrando sesión por error de auth: ${session.error}`)
      signOut({ redirect: false })
    }
  }, [session])
  return null
}

function TermsAcceptHandler() {
  const { data: session, update } = useSession()
  useEffect(() => {
    if (!session?.id_token || session.termsAcceptedAt) return
    if (localStorage.getItem("rumbo_terms_accepted") !== "true") return

    let cancelled = false
    api.patch("/users/me/terms", undefined, { token: session.id_token })
      .then(({ data: user }) => {
        if (!user || cancelled) return
        localStorage.removeItem("rumbo_terms_accepted")
        update({ termsAcceptedAt: user.terms_accepted_at })
      })
      .catch((e) => console.error("Error aceptando términos:", e))

    return () => { cancelled = true }
  }, [session?.id_token, session?.termsAcceptedAt, update])
  return null
}

function LoginTracker() {
  const { data: session, status } = useSession()
  useEffect(() => {
    if (status !== "authenticated" || !session) return
    // Solo confirma el evento si el login se disparó desde un click nuestro
    // (AuthModal / AgregarLugar) — evita contar como "login" cada vez que
    // alguien vuelve a abrir la app ya logueado.
    if (localStorage.getItem("rumbo_pending_login_track") !== "1") return
    localStorage.removeItem("rumbo_pending_login_track")
    trackEvent("login", { method: "google" })
  }, [status, session])
  return null
}

function FavoritesLoader() {
  const { data: session, status } = useSession()
  const { loadFavorites } = useFavoritesStore()

  // Sin sesión (cerró, o venció): fuera lo guardado del que estaba.
  useEffect(() => {
    if (status !== "unauthenticated") return
    useFavoritesStore.getState().clear()
    useSavedGuidesStore.getState().clear()
  }, [status])

  useEffect(() => {
    if (!session?.id_token) return
    const token = session.id_token
    // "Guardar guía" en una nota del blog, sin sesión: se guarda al volver.
    const guide = takePendingAction("guide")
    if (guide) {
      api.post(`/blog/posts/${guide.slug}/save`, undefined, { token })
        .catch(() => {})
        .finally(() => useSavedGuidesStore.getState().load(token))
    }
    // Tocó ❤️ sin sesión: se guarda apenas vuelve del login.
    const pending = takePendingAction("favorite")
    if (pending?.kind === "favorite") {
      api.post(`/favorites/${pending.spotId}`, undefined, { token })
        .catch(() => {}) // 409 = ya estaba; otro error: queda como antes
        .finally(() => loadFavorites(token))
      return
    }
    loadFavorites(token)
  }, [session?.id_token, loadFavorites])

  return null
}

export default function Providers({ children }) {
  return (
    <SessionProvider refetchInterval={5 * 60}>
      <AuthErrorHandler />
      <TermsAcceptHandler />
      <LoginTracker />
      <FavoritesLoader />
      {children}
    </SessionProvider>
  )
}