"use client"

// La capa de OpenStreetMap de todos los mapas de Rumbo, con su atribución
// (la pide la licencia de OSM). Antes estaba copiada en cada mapa.
import { TileLayer } from "react-leaflet"

export const OSM_TILES = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'

export default function OsmTiles() {
  return <TileLayer url={OSM_TILES} attribution={OSM_ATTRIBUTION} />
}
