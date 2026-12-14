import asyncio
import contextlib
import os
from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from routers import admin_summary, spots, spot_owner, spot_admin, categories, amenities, routes, sectors, upsert, images, favorites, reviews, users, glamping, climbingroutes, change_requests, contributions, reports, notifications, claims, home, me, item_photos, owner_edits, spot_forecast, blog, localities, bug_reports
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from limiter import limiter
from sqlalchemy import text
from sqlalchemy.orm import Session
from database import get_db
import uploads
import observability
import cloudinary_config  # noqa: F401  (configura Cloudinary al arrancar)

# Los logs (nivel INFO): antes que nada.
observability.setup()

# El esquema lo manejan las migraciones de Alembic (backend/alembic/), no
# create_all: create_all solo crea tablas que no existen, nunca agrega
# columnas ni índices a una tabla existente. Correr `alembic upgrade head`
# antes de levantar el server (el deploy lo hace en el start command).

@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    # Borra de Cloudinary lo que se subió y nunca quedó registrado
    # (uploads.py). UPLOAD_CLEANUP=off la apaga.
    task = None if os.getenv("UPLOAD_CLEANUP") == "off" else asyncio.create_task(uploads.cleanup_forever())
    yield
    if task:
        task.cancel()


# En Railway (producción) no se publica la documentación de la API (/docs,
# /redoc, /openapi.json): no hace falta anunciar todos los endpoints.
# API_DOCS=on la vuelve a mostrar. En local y en los tests, sí está.
IN_RAILWAY = bool(os.getenv("RAILWAY_ENVIRONMENT_NAME") or os.getenv("RAILWAY_ENVIRONMENT"))
SHOW_DOCS = not IN_RAILWAY or os.getenv("API_DOCS") == "on"

app = FastAPI(
    lifespan=lifespan,
    docs_url="/docs" if SHOW_DOCS else None,
    redoc_url="/redoc" if SHOW_DOCS else None,
    openapi_url="/openapi.json" if SHOW_DOCS else None,
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Nada de lo que este backend recibe necesita ser grande — las imágenes
# suben directo del navegador a Cloudinary, nunca pasan por acá. 1MB es de
# sobra para cualquier JSON legítimo, y frena payloads gigantes pensados
# para gastar memoria/ancho de banda. Chequea Content-Length antes de leer
# el body — no cubre requests con Transfer-Encoding: chunked sin ese header,
# pero es el caso común y no bloqueante para el resto del pipeline.
MAX_BODY_BYTES = 1 * 1024 * 1024

@app.middleware("http")
async def limit_body_size(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length:
        # Un Content-Length que no es un número daba 500.
        if not content_length.isdigit():
            return JSONResponse(status_code=400, content={"detail": "Content-Length inválido"})
        if int(content_length) > MAX_BODY_BYTES:
            return JSONResponse(status_code=413, content={"detail": "Request demasiado grande"})
    return await call_next(request)

# rumbo-eight.vercel.app no es este sitio (es otra app): no va acá.
origins = ["https://rumboapp.uy", "https://www.rumboapp.uy"]
# El frontend en la compu (npm run dev), solo fuera de producción.
if not IN_RAILWAY:
    origins.append("http://localhost:3000")
frontend_url = os.getenv("FRONTEND_URL")
if frontend_url:
    origins.append(frontend_url)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # Sin esto, el navegador bloquea la lectura de X-Total-Count desde el
    # frontend (headers custom no son legibles cross-origin por default,
    # aunque estén en la respuesta) — lo usa la paginación de /spots y reviews.
    expose_headers=["X-Total-Count"],
)

# Para saber si el backend está vivo (Railway puede usarlo para no dar por
# bueno un deploy que arrancó pero no responde): prueba la base con una
# consulta mínima. Sin detalles del error: es público.
@app.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        return JSONResponse(status_code=503, content={"status": "error"})
    return {"status": "ok"}


# spot_owner antes que spots: /spots/mine tiene que ganarle a /spots/{id}.
app.include_router(spot_owner.router)
app.include_router(spot_admin.router)
app.include_router(spots.router)
app.include_router(categories.router)
app.include_router(routes.router)
app.include_router(sectors.router)
app.include_router(amenities.router)
app.include_router(upsert.router)
app.include_router(images.router)
app.include_router(favorites.router)
app.include_router(reviews.router)
app.include_router(users.router)
app.include_router(glamping.router)
app.include_router(climbingroutes.router)
app.include_router(change_requests.router)
app.include_router(contributions.router)
app.include_router(reports.router)
app.include_router(notifications.router)
app.include_router(claims.router)
app.include_router(home.router)
app.include_router(me.router)
app.include_router(item_photos.router)
app.include_router(owner_edits.router)
app.include_router(admin_summary.router)
app.include_router(spot_forecast.router)
app.include_router(blog.router)
app.include_router(blog.admin_router)
app.include_router(localities.router)
app.include_router(bug_reports.router)
