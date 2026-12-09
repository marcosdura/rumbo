// Opciones de Sentry compartidas por el navegador (instrumentation-client.ts)
// y el servidor (instrumentation.ts). Sin datos personales: ni usuario, ni
// cookies (la de la sesión), ni headers (Authorization lleva el token), ni el
// cuerpo de los pedidos, ni los parámetros de la URL. Solo errores: el
// rendimiento (traces) gasta la cuota gratis.
import type { DataCollection } from "@sentry/core"

const dataCollection: DataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
}

export const SENTRY_OPTIONS = {
  tracesSampleRate: 0,
  dataCollection,
}
