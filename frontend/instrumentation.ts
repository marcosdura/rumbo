// Errores del servidor de Next (páginas, rutas de la API) a Sentry, solo si
// está NEXT_PUBLIC_SENTRY_DSN (instrumentation-client.ts hace lo mismo en el
// navegador).
import type { Instrumentation } from "next"
import { SENTRY_OPTIONS } from "@/lib/monitoring"

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN

export async function register() {
  if (!dsn) return
  const Sentry = await import("@sentry/nextjs")
  Sentry.init({
    dsn,
    environment: process.env.VERCEL_ENV ?? "production",
    ...SENTRY_OPTIONS,
  })
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (!dsn) return
  const Sentry = await import("@sentry/nextjs")
  Sentry.captureRequestError(...args)
}
