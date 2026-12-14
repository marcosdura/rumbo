export const CAMPING_AMENITY_GROUPS = [
  {
    label: "Básicos",
    amenities: [
      { id: 1,  label: "Ducha" },
      { id: 2,  label: "Agua caliente" },
      { id: 3,  label: "Baños" },
      { id: 4,  label: "Agua potable" },
      { id: 5,  label: "Electricidad" },
      { id: 22, label: "WiFi" },
      { id: 6,  label: "Lavadero" },
    ],
  },
  {
    label: "Cocina",
    amenities: [
      { id: 7,  label: "Parrillero" },
      { id: 8,  label: "Cocina compartida" },
      { id: 9,  label: "Comedor" },
      { id: 10, label: "Heladera" },
      { id: 11, label: "Leña disponible" },
      { id: 29, label: "Zona para fogón" },
      { id: 24, label: "Proveeduría/kiosco" },
      { id: 25, label: "Cafetería" },
      { id: 26, label: "Restaurante/bar" },
    ],
  },
  {
    label: "Actividades",
    amenities: [
      { id: 15, label: "Acceso a río/lago/mar" },
      { id: 16, label: "Playa" },
      { id: 21, label: "Kayak" },
      { id: 45, label: "Pesca" },
      { id: 20, label: "Alquiler de bicis" },
      { id: 17, label: "Cancha de fútbol" },
      { id: 18, label: "Cancha de vóley" },
      { id: 19, label: "Piscina" },
    ],
  },
  {
    label: "El terreno",
    amenities: [
      { id: 12, label: "Sombra" },
      { id: 14, label: "Parcelas delimitadas" },
      { id: 13, label: "Mesas y bancos" },
    ],
  },
  {
    label: "Servicios",
    amenities: [
      { id: 27, label: "Estacionamiento" },
      { id: 28, label: "Seguridad" },
      { id: 30, label: "Tomas para camper/van" },
      { id: 31, label: "Área para motorhomes" },
    ],
  },
] as const

export const CAMPING_PRICE_RANGES = [
  { value: "gratis", label: "Gratis" },
  { value: "bajo",   label: "Bajo (< $300)" },
  { value: "medio",  label: "Medio ($300–$800)" },
  { value: "alto",   label: "Alto (+ $800)" },
] as const

export type PriceRangeValue = typeof CAMPING_PRICE_RANGES[number]["value"]

export interface CampingFilterState {
  amenityIds:  number[]
  priceRanges: PriceRangeValue[]
}

export const EMPTY_CAMPING_FILTERS: CampingFilterState = {
  amenityIds:  [],
  priceRanges: [],
}

export function countActiveCampingFilters(f: CampingFilterState): number {
  return f.amenityIds.length + f.priceRanges.length
}
