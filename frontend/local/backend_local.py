"""Backend de `npm run local` (local/run.mjs): Rumbo entero en tu compu, para
mirar cambios sin tocar producción. Nunca lo importa producción.

- Base: un SQLite en .rumbo-local/ (fuera del repo: está en el .gitignore).
  La primera vez se llena con backend/demo_data.py; después se reusa, con
  lo que hayas cargado. Login de prueba, Cloudinary sin salir a internet y
  sin límite de pedidos: e2e/backend_base.py.
- Las fotos que subís llegan a /__local/cloudinary/upload (abajo) y quedan
  en .rumbo-local/fotos/.
- Pronóstico: el real de Open-Meteo (solo lee; no manda nada tuyo).

Uso: python local/backend_local.py <puerto> <archivo .db>
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "e2e"))
from backend_base import amenity_names, prepare  # noqa: E402

PORT = int(sys.argv[1])
DB_FILE = os.path.abspath(sys.argv[2])
ADMIN = os.environ["LOCAL_ADMIN"]
USERS = os.environ["LOCAL_USERS"].split(",")

fresh = not os.path.exists(DB_FILE)
main = prepare("sqlite:///" + DB_FILE.replace("\\", "/"), ADMIN, os.environ["LOCAL_FRONTEND"])

if fresh:
    import demo_data  # noqa: E402
    from database import SessionLocal  # noqa: E402

    db = SessionLocal()
    demo_data.load(db, ADMIN, USERS, amenity_names())
    db.close()
else:
    # Una base de antes del blog: se le suman las notas de ejemplo.
    import demo_blog  # noqa: E402
    from database import SessionLocal  # noqa: E402
    from models import BlogPost  # noqa: E402

    db = SessionLocal()
    if db.query(BlogPost).count() == 0:
        try:
            demo_blog.load(db)
            db.commit()
        except Exception as e:  # un lugar de ejemplo que ya borraste, por ejemplo
            db.rollback()
            print(f"No se pudieron cargar las notas de ejemplo del blog: {e}", flush=True)
    db.close()

# ─── Cloudinary de mentira para las subidas ─────────────────────────────────
# El navegador sube las fotos acá (NEXT_PUBLIC_CLOUDINARY_UPLOAD_URL, que
# pone local/run.mjs) y no a api.cloudinary.com: interceptar esa subida en la
# ventana no servía (Chromium no le pasa a Playwright el contenido de un
# archivo del formulario y las fotos se guardaban vacías). Se guardan en
# .rumbo-local/fotos/ con el nombre que lee local/intercept.mjs (findPhoto).
import re  # noqa: E402
from email.parser import BytesParser  # noqa: E402
from email.policy import HTTP  # noqa: E402

from fastapi import Request  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402

PHOTOS = os.path.join(os.path.dirname(DB_FILE), "fotos")
EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}


def parse_upload(body: bytes, content_type: str) -> tuple[str, str, bytes] | None:
    """(public_id con su carpeta, tipo, bytes) de la subida que arma lib/uploadImage.ts."""
    head = f"Content-Type: {content_type}\r\n\r\n".encode()
    message = BytesParser(policy=HTTP).parsebytes(head + body)
    if not message.is_multipart():
        return None
    fields, file = {}, None
    for part in message.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if name == "file":
            file = (part.get_content_type(), part.get_payload(decode=True) or b"")
        elif name:
            fields[name] = part.get_content().strip()
    if not file or not fields.get("public_id"):
        return None
    folder = fields.get("folder", "")
    public_id = f"{folder}/{fields['public_id']}" if folder else fields["public_id"]
    return public_id, file[0], file[1]


@main.app.post("/__local/cloudinary/upload")
async def local_cloudinary_upload(request: Request):
    parsed = parse_upload(await request.body(), request.headers.get("content-type", ""))
    if not parsed:
        return JSONResponse({"error": {"message": "Subida inválida"}}, status_code=400)
    public_id, file_type, data = parsed
    ext = EXT.get(file_type)
    if not ext or not data or not re.fullmatch(r"[\w-]+(/[\w-]+)*", public_id):
        return JSONResponse({"error": {"message": "Formato no soportado en local"}}, status_code=400)
    os.makedirs(PHOTOS, exist_ok=True)
    with open(os.path.join(PHOTOS, f"{public_id.replace('/', '__')}.{ext}"), "wb") as f:
        f.write(data)
    return {"public_id": public_id, "secure_url": f"https://res.cloudinary.com/rumbo-local/image/upload/{public_id}"}


if __name__ == "__main__":
    import uvicorn
    print(f"backend local en http://localhost:{PORT} (base {DB_FILE})", flush=True)
    uvicorn.run(main.app, host="127.0.0.1", port=PORT, log_level="warning")
