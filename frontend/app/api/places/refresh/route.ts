import { revalidateTag } from "next/cache"
import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/app/api/auth/[...nextauth]/route"
import { PLACES_TAG } from "@/lib/placesCache"

// Descarta las listas guardadas de lugares (ver lib/placesCache.ts). Con
// sesión alcanza: también la usan los dueños al editar, y solo hace que la
// próxima visita pida la lista de nuevo.
export async function POST() {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  // expire: 0 = la próxima visita espera lo nuevo. Con "max" recibiría otra
  // vez la copia vieja, que es lo que se quiere evitar.
  revalidateTag(PLACES_TAG, { expire: 0 })
  return NextResponse.json({ ok: true })
}
