import { compressImage } from "./compressImage"

// Espejo de allowed_formats en app/api/upload/signature/route.ts — esto es
// solo UX (falla rápido antes de comprimir/subir), la validación real que
// no se puede saltear está firmada del lado de Cloudinary.
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"]
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024 // 15MB antes de comprimir

export interface PublicIdParams {
  spotId: number
}

export interface CloudinaryUploadResult {
  url: string
  publicId: string
}

// Antes era `Categoria/Nombre/NombreN`, con N = cantidad de fotos + 1: un id
// predecible y que se repetía (borrar la foto 1 de 3 y subir otra generaba
// otra vez Nombre3, pisando la tercera). Ahora es el id del spot + 16 hex
// aleatorios — no depende del nombre (que puede cambiar) ni de cuántas fotos
// hay. El backend (`can-upload`) exige exactamente este formato.
export function buildPublicId(spotId: number): string {
  const random = crypto.randomUUID().replace(/-/g, "").slice(0, 16)
  return `${spotId}/${random}`
}

export async function uploadImageToCloudinary(
  file: File,
  publicIdParams: PublicIdParams
): Promise<CloudinaryUploadResult> {
  const publicId = buildPublicId(publicIdParams.spotId)
  return uploadSigned(file, publicId, "/api/upload/signature", { publicId, spotId: publicIdParams.spotId })
}

// Una foto del blog (solo el admin): va a rumbo/blog con un id al azar. El
// publicId que devuelve ya trae la carpeta ("rumbo/blog/…"): es lo que se
// guarda en la nota.
export async function uploadBlogImage(file: File): Promise<CloudinaryUploadResult> {
  const publicId = crypto.randomUUID().replace(/-/g, "").slice(0, 16)
  return uploadSigned(file, publicId, "/api/upload/blog-signature", { publicId })
}

async function uploadSigned(file: File, publicId: string, signatureUrl: string, signatureBody: object): Promise<CloudinaryUploadResult> {
  const compressedFile = await compressImage(file)

  const sigRes = await fetch(signatureUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(signatureBody),
  })
  if (!sigRes.ok) {
    // Llegó al tope de fotos (por hora o por día), o no se puede (409): el
    // motivo, para mostrarlo.
    if (sigRes.status === 429) throw new Error((await sigRes.json().catch(() => null))?.error ?? "Subiste muchas fotos. Probá de nuevo más tarde.")
    if (sigRes.status === 409) throw new Error((await sigRes.json().catch(() => null))?.error ?? "No se pudo subir la foto.")
    throw new Error("No se pudo obtener la firma de upload")
  }
  const { signature, timestamp, folder, apiKey, cloudName, allowedFormats, overwrite } = await sigRes.json()

  const formData = new FormData()
  formData.append("file", compressedFile)
  formData.append("api_key", apiKey)
  formData.append("timestamp", timestamp.toString())
  formData.append("signature", signature)
  formData.append("folder", folder)
  formData.append("public_id", publicId)
  // Tiene que viajar igual que se firmó — Cloudinary recalcula la firma
  // sobre los parámetros que realmente llegan en este POST, así que si
  // falta este campo (o viene distinto), la firma no matchea y rechaza.
  formData.append("allowed_formats", allowedFormats)
  formData.append("overwrite", overwrite)

  // En `npm run local` va al backend local (local/backend_local.py): la
  // subida no sale a Cloudinary y la foto queda en la compu.
  const uploadRes = await fetch(
    process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_URL || `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    {
      method: "POST",
      body: formData,
    }
  )

  if (!uploadRes.ok) {
    const errorData = await uploadRes.json()
    throw new Error(errorData.error?.message || "Error al subir imagen a Cloudinary")
  }

  const data = await uploadRes.json()
  // Con overwrite=false, si el public_id ya existe Cloudinary no da error:
  // devuelve 200 con el archivo VIEJO y `existing: true`. Tomarlo como éxito
  // sería asociar al spot una foto que no es la que se subió.
  if (data.existing) {
    throw new Error("Ya existe una imagen con ese identificador")
  }
  return { url: data.secure_url, publicId: data.public_id }
}
