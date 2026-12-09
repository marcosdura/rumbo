"""Las fotos del blog que ya no usa ninguna nota (rumbo/blog/ en Cloudinary).

El editor sube cada foto apenas se elige (app/api/upload/blog-signature),
antes de guardar la nota. Si después se saca de la nota, o la nota nunca se
guarda o se borra, la foto queda en Cloudinary sin que nada la use. A
diferencia de las de los lugares no hay un permiso por subida
(UploadTicket): se mira Cloudinary directo y se borra lo que tenga más de
ORPHAN_AFTER y ninguna nota (borrador o publicada) nombre. Corre junto con
la limpieza de las subidas de los lugares (uploads.run_cleanup).
"""
import logging
from datetime import datetime, timedelta, timezone
from typing import Callable, Iterable

from sqlalchemy.orm import Session

import blog
from models import BlogPost
from spot_changes import destroy_cloudinary_images

PREFIX = "rumbo/blog/"
# Una foto recién subida puede estar esperando que se guarde la nota.
ORPHAN_AFTER = timedelta(hours=24)
MAX_DESTROY = 200

log = logging.getLogger("blog_cleanup")

Resource = dict  # {"public_id": str, "created_at": "2026-11-12T10:00:00Z"}


def cloudinary_resources() -> Iterable[Resource]:
    """Todo lo que hay en rumbo/blog/ (la Admin API de Cloudinary, por páginas)."""
    import cloudinary.api
    cursor = None
    while True:
        page = cloudinary.api.resources(type="upload", prefix=PREFIX, max_results=500, next_cursor=cursor)
        yield from page.get("resources", [])
        cursor = page.get("next_cursor")
        if not cursor:
            return


def _created(resource: Resource) -> datetime | None:
    try:
        return datetime.fromisoformat(str(resource["created_at"]).replace("Z", "+00:00"))
    except (KeyError, ValueError):
        return None


def cleanup_blog_orphans(
    db: Session,
    now: datetime | None = None,
    list_resources: Callable[[], Iterable[Resource]] = cloudinary_resources,
    destroy: Callable[[list[str]], None] = destroy_cloudinary_images,
) -> dict:
    now = now or datetime.now(timezone.utc)
    used: set[str] = set()
    for post in db.query(BlogPost).all():
        used |= blog.image_ids(post)
    orphans = []
    for resource in list_resources():
        public_id = resource.get("public_id", "")
        created = _created(resource)
        if not public_id.startswith(PREFIX) or public_id in used:
            continue
        # Sin fecha, o reciente: puede estar por guardarse.
        if created is None or created > now - ORPHAN_AFTER:
            continue
        orphans.append(public_id)
        if len(orphans) >= MAX_DESTROY:
            break
    if orphans:
        destroy(orphans)
    return {"destroyed": len(orphans), "in_use": len(used)}
