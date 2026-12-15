// Las listas públicas de lugares (buscador, home, /lugares y sitemap) se
// guardan un rato en el servidor. Vencida la copia, la primera visita todavía
// recibe la vieja: un lugar recién publicado no salía en las tarjetas hasta
// recargar (en el mapa sí, que pide siempre en vivo). Todas llevan esta
// etiqueta, y al cambiar un lugar se descartan juntas.
export const PLACES_TAG = "places"

export const placesCache = (seconds: number) => ({ next: { revalidate: seconds, tags: [PLACES_TAG] } })

// Desde el navegador, después de publicar, editar o borrar un lugar. Si
// falla no se avisa: el cambio ya se guardó y las copias vencen solas.
// keepalive: que salga igual aunque se cierre o cambie la página.
export async function refreshPublicPlaces(): Promise<void> {
  try {
    await fetch("/api/places/refresh", { method: "POST", keepalive: true })
  } catch {
    // ver arriba
  }
}
