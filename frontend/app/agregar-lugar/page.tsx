import AgregarLugar from "@/components/agregar-lugar/AgregarLugar"
import { isAdminSession } from "@/lib/adminSession"

// El admin puede cargar un lugar sin fotos; cualquier otro, al menos una.
export default async function Page() {
  return <AgregarLugar isAdmin={await isAdminSession()} />
}
