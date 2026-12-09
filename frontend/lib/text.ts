// Texto: comparar sin tildes ni mayúsculas, y escapar lo que va adentro de
// HTML armado a mano (los globos y pines de Leaflet). Antes cada pantalla
// tenía su copia.

// "Río Negro" → "Rio Negro".
export const stripAccents = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")

// Para comparar: sin tildes, en minúsculas y sin espacios de más.
// "  Cerro   ARÉQUITA " → "cerro arequita".
export const fold = (text: string) => stripAccents(text).toLowerCase().replace(/\s+/g, " ").trim()

// Lo que escribe alguien, adentro de un HTML: nunca como etiquetas.
export const escapeHtml = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
