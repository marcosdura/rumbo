// Errores del navegador a Sentry, solo si está NEXT_PUBLIC_SENTRY_DSN. La
// librería se baja recién en ese caso: sin monitoreo configurado, la página
// no pesa más. Sin datos personales y solo errores (lib/monitoring.ts).
import { SENTRY_OPTIONS } from "@/lib/monitoring"

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN

if (dsn) {
  import("@sentry/nextjs").then(Sentry => {
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? "production",
      ...SENTRY_OPTIONS,
    })
  }).catch(() => {})
}
