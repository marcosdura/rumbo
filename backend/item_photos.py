"""Fotos de rutas de trekking, sectores y vías de escalada, y la foto de una
reseña (models.ItemPhoto).

- Las sube cualquier usuario logueado, a una ruta, sector o vía publicada de
  un lugar publicado. Todas pasan por revisión del admin (salvo las del
  admin): cada foto es un aporte (contributions.py), con su aviso al autor.
- Agregar lugar sube las fotos apenas crea la ruta, sector o vía, que puede
  estar todavía en revisión: a esa la puede sumar fotos quien la propuso, y
  el dueño a las de su lugar todavía sin aprobar.
- Hasta 3 por ruta, sector o vía, contando las que están en revisión.
- Una por reseña: la sube solo su autor, y también pasa por revisión (la
  reseña se publica al instante; la foto, cuando la aprueba el admin).
- Un lugar publicado sin dueño (ownership.has_owner): cualquier usuario
  logueado puede proponerle fotos, hasta completar las 10 del lugar
  (contando las que esperan revisión). A uno con dueño no: las suma él desde
  su panel. De a una persona por vez: mientras las de alguien esperan
  revisión, nadie más puede mandar. Al aprobarse pasan a la galería
  (spot_images); si se rechazan, el lugar vuelve a quedar abierto.
- Se suben a Cloudinary con el formato de la carpeta del lugar
  ("{spot_id}/{16 hex}", el que firma can-upload) y se guarda el public_id,
  como las fotos de los lugares.
"""
import re

from fastapi import HTTPException
from sqlalchemy.orm import Session

from auth import is_admin
import contributions
from models import ClimbingRoute, ClimbingSector, Contribution, ItemPhoto, Review, Route, SpotDB, SpotImage
from ownership import can_manage_spot, has_owner

MAX_PHOTOS = 3
# Las fotos de un lugar (igual que spot_changes.MAX_PHOTOS, que importa este módulo).
SPOT_MAX_PHOTOS = 10
# Cuántas fotos admite cada tipo (por defecto MAX_PHOTOS).
MAX_BY_TARGET = {"review": 1}

# target -> (modelo, columna de item_photos)
TARGETS = {
    "trekking_route": (Route, "trekking_route_id"),
    "climbing_sector": (ClimbingSector, "climbing_sector_id"),
    "climbing_route": (ClimbingRoute, "climbing_route_id"),
    "review": (Review, "review_id"),
}


def max_photos(target: str) -> int:
    return MAX_BY_TARGET.get(target, MAX_PHOTOS)


def target_spot(target: str, item):
    return item.sector.spot if target == "climbing_route" else item.spot


def _is_public(target: str, item, spot) -> bool:
    if not spot.is_approved or spot.owner_deleted_at is not None or not item.is_approved:
        return False
    return target != "climbing_route" or item.sector.is_approved


def _proposed_by(db: Session, target: str, item, email: str) -> bool:
    """¿La propuso `email` y está en revisión? Una vía de un sector sugerido
    no tiene aporte propio: va con el del sector."""
    kind, item_id = target, item.id
    if target == "climbing_route" and not item.sector.is_approved:
        kind, item_id = "climbing_sector", item.sector_id
    return db.query(Contribution).filter_by(kind=kind, item_id=item_id, status="pending", author_email=email).first() is not None


def get_target(db: Session, target: str, target_id: int, user: dict):
    """La ruta, sector o vía a la que se suben fotos (404 si no se puede):
    publicada, o en revisión si la propuso este usuario, o de su lugar
    todavía sin aprobar."""
    if target not in TARGETS:
        raise HTTPException(status_code=422, detail="Tipo desconocido")
    model, _ = TARGETS[target]
    item = db.query(model).execution_options(include_pending=True).filter(model.id == target_id).first()
    spot = target_spot(target, item) if item else None
    if not item or not spot or spot.owner_deleted_at is not None:
        raise HTTPException(status_code=404, detail="No encontrado")
    # La foto de una reseña la sube solo quien la escribió.
    if target == "review":
        if spot.is_approved and item.user_id == user.get("sub"):
            return item, spot
        raise HTTPException(status_code=404, detail="No encontrado")
    if _is_public(target, item, spot) or is_admin(user):
        return item, spot
    if not spot.is_approved and can_manage_spot(spot, user):
        return item, spot
    if spot.is_approved and _proposed_by(db, target, item, user.get("email")):
        return item, spot
    raise HTTPException(status_code=404, detail="No encontrado")


def count_photos(db: Session, target: str, target_id: int) -> int:
    """Publicadas y en revisión: el tope de 3 cuenta las dos."""
    _, column = TARGETS[target]
    return (
        db.query(ItemPhoto).execution_options(include_pending=True)
        .filter(getattr(ItemPhoto, column) == target_id)
        .count()
    )


def free_slots(db: Session, target: str, target_id: int) -> int:
    return max(0, max_photos(target) - count_photos(db, target, target_id))


def normalize_public_id(spot_id: int, public_id: str):
    """Cloudinary guarda la foto en la carpeta "rumbo/spots": se acepta con o
    sin ese prefijo, siempre del lugar de la ruta."""
    if re.fullmatch(rf"(rumbo/spots/)?{spot_id}/[0-9a-f]{{16}}", public_id or ""):
        return public_id if public_id.startswith("rumbo/spots/") else f"rumbo/spots/{public_id}"
    return None


def is_public_id_used(db: Session, public_id: str) -> bool:
    short = public_id.removeprefix("rumbo/spots/")
    variants = [public_id, short]
    return bool(
        db.query(ItemPhoto).execution_options(include_pending=True).filter(ItemPhoto.cloudinary_public_id.in_(variants)).first()
        or db.query(SpotImage).filter(SpotImage.cloudinary_public_id.in_(variants)).first()
    )


def add_photos(db: Session, target: str, target_id: int, public_ids: list[str], user: dict):
    """Crea las fotos (en revisión salvo el admin). Devuelve las creadas."""
    item, spot = get_target(db, target, target_id, user)
    if not public_ids:
        raise HTTPException(status_code=422, detail="Elegí al menos una foto.")
    if len(public_ids) > free_slots(db, target, target_id):
        limit = max_photos(target)
        raise HTTPException(status_code=409, detail="Ya tiene su foto (puede estar en revisión)." if limit == 1 else f"Ya tiene el máximo de {limit} fotos (contando las que están en revisión).")
    normalized = []
    for raw in public_ids:
        public_id = normalize_public_id(spot.id, raw)
        if not public_id:
            raise HTTPException(status_code=400, detail="Foto con formato inválido")
        if public_id in normalized or is_public_id_used(db, public_id):
            raise HTTPException(status_code=409, detail="Esa foto ya está cargada")
        normalized.append(public_id)

    pending = not is_admin(user)
    _, column = TARGETS[target]
    created = []
    for public_id in normalized:
        photo = ItemPhoto(spot_id=spot.id, cloudinary_public_id=public_id, uploaded_by=user.get("email"), **{column: item.id})
        db.add(photo)
        db.flush()
        contributions.register(db, "photo", photo, spot, user, pending)
        created.append(photo)
    return created


def photos_of(db: Session, target: str, target_ids: list[int]) -> dict[int, list[dict]]:
    """Las fotos publicadas de cada ruta, sector o vía, en orden de subida."""
    if not target_ids:
        return {}
    _, column = TARGETS[target]
    col = getattr(ItemPhoto, column)
    rows = db.query(ItemPhoto).filter(col.in_(target_ids)).order_by(ItemPhoto.id).all()
    result: dict[int, list[dict]] = {i: [] for i in target_ids}
    for p in rows:
        result[getattr(p, column)].append({"id": p.id, "cloudinary_public_id": p.cloudinary_public_id})
    return result


def slots_of(db: Session, target: str, target_ids: list[int]) -> dict[int, int]:
    """Cuántas fotos más se pueden subir a cada una (para el botón)."""
    if not target_ids:
        return {}
    _, column = TARGETS[target]
    col = getattr(ItemPhoto, column)
    counts = {i: 0 for i in target_ids}
    for (tid,) in db.query(col).execution_options(include_pending=True).filter(col.in_(target_ids)).all():
        counts[tid] += 1
    return {i: max(0, max_photos(target) - n) for i, n in counts.items()}


def owner_view(db: Session, target: str, target_ids: list[int]) -> dict[int, list[dict]]:
    """Para el panel del dueño: todas las fotos, también las en revisión."""
    if not target_ids:
        return {}
    _, column = TARGETS[target]
    col = getattr(ItemPhoto, column)
    rows = db.query(ItemPhoto).execution_options(include_pending=True).filter(col.in_(target_ids)).order_by(ItemPhoto.id).all()
    result: dict[int, list[dict]] = {i: [] for i in target_ids}
    for p in rows:
        result[getattr(p, column)].append({"id": p.id, "cloudinary_public_id": p.cloudinary_public_id, "is_approved": p.is_approved})
    return result


def owner_remove(db: Session, photo_id: int, user: dict) -> str:
    """El dueño del lugar (o el admin) saca una foto de una ruta, sector o
    vía, aunque la haya subido otra persona: es su lugar, y sacar no publica
    nada nuevo. Si estaba en revisión, su aporte queda retirado. El admin se
    entera. Devuelve el archivo a destruir después del commit."""
    from notifications import notify_admin
    from ownership import assert_owns_spot
    photo = db.query(ItemPhoto).execution_options(include_pending=True).filter(ItemPhoto.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="No encontrado")
    # La foto de una reseña es de quien la escribió: la saca él (o el admin),
    # no el dueño del lugar.
    if photo.review_id is not None:
        if not is_admin(user) and photo.review.user_id != user.get("sub"):
            raise HTTPException(status_code=403, detail="No autorizado")
        contributions.withdraw_for_deleted_item(db, "photo", photo.id, user.get("email"))
        public_id = photo.cloudinary_public_id
        db.delete(photo)
        return public_id
    spot = assert_owns_spot(db, photo.spot_id, user)
    contributions.withdraw_for_deleted_item(db, "photo", photo.id, user.get("email"))
    if not is_admin(user):
        notify_admin(db, "admin_content_removed", f"El dueño de «{spot.name}» sacó una foto de «{photo.target_name}»", body=user.get("email"))
    public_id = photo.cloudinary_public_id
    db.delete(photo)
    return public_id


def photos_for_deleted(db: Session, column: str, ids: list[int], by: str) -> list[str]:
    """Al borrar rutas, sectores o vías: se borran sus fotos (también las en
    revisión; a mano, sin depender del ON DELETE CASCADE), se cierran sus
    aportes y se devuelven los archivos para destruir después del commit."""
    if not ids:
        return []
    rows = db.query(ItemPhoto).execution_options(include_pending=True).filter(getattr(ItemPhoto, column).in_(ids)).all()
    for photo in rows:
        contributions.withdraw_for_deleted_item(db, "photo", photo.id, by)
        db.delete(photo)
    return [p.cloudinary_public_id for p in rows]


def review_photos(db: Session, review_ids: list[int], mine: set[int] = frozenset()) -> dict[int, dict]:
    """La foto de cada reseña: la publicada, y para las del que pregunta
    (`mine`) también la que está en revisión, marcada pending."""
    if not review_ids:
        return {}
    rows = (
        db.query(ItemPhoto).execution_options(include_pending=True)
        .filter(ItemPhoto.review_id.in_(review_ids)).order_by(ItemPhoto.id).all()
    )
    result: dict[int, dict] = {}
    for p in rows:
        if p.is_approved or p.review_id in mine:
            result[p.review_id] = {"id": p.id, "cloudinary_public_id": p.cloudinary_public_id, "pending": not p.is_approved}
    return result


# -------- Las primeras fotos de un lugar --------

def _spot_proposals(db: Session, spot_id: int):
    """Las fotos propuestas para la galería del lugar que esperan revisión."""
    return (
        db.query(ItemPhoto).execution_options(include_pending=True)
        .filter(
            ItemPhoto.spot_id == spot_id,
            ItemPhoto.is_approved == False,  # noqa: E712
            ItemPhoto.trekking_route_id.is_(None), ItemPhoto.climbing_sector_id.is_(None),
            ItemPhoto.climbing_route_id.is_(None), ItemPhoto.review_id.is_(None),
        )
        .order_by(ItemPhoto.id)
        .all()
    )


def open_to_photos(spot: SpotDB) -> bool:
    """¿Cualquiera con cuenta le puede proponer fotos? Publicado y sin dueño."""
    return bool(spot.is_approved) and spot.owner_deleted_at is None and not has_owner(spot)


def spot_free_slots(db: Session, spot_id: int) -> int:
    """Cuántas fotos más entran: 10 menos las publicadas y las propuestas."""
    published = db.query(SpotImage).filter(SpotImage.spot_id == spot_id).count()
    return max(0, SPOT_MAX_PHOTOS - published - len(_spot_proposals(db, spot_id)))


def spot_proposal_state(db: Session, spot: SpotDB, user: dict | None) -> str | None:
    """Para la página del lugar: "mine" si las fotos que esperan revisión
    son de quien mira, "other" si son de otra persona, None si no hay."""
    pending = _spot_proposals(db, spot.id)
    if not pending:
        return None
    return "mine" if user and pending[0].uploaded_by == user.get("email") else "other"


def spot_proposal_blocker(db: Session, spot: SpotDB, user: dict) -> HTTPException | None:
    """Por qué `user` no puede proponer fotos para `spot` (None si puede):
    404 si el lugar no está publicado, 409 si no corresponde."""
    if not spot.is_approved or spot.owner_deleted_at is not None:
        return HTTPException(status_code=404, detail="No encontrado")
    if has_owner(spot) and not is_admin(user):
        mine = spot.owner_email == user.get("email")
        return HTTPException(status_code=409, detail="Es tu lugar: sumá las fotos desde Administrar." if mine
                             else "Este lugar tiene dueño: las fotos las suma él.")
    if spot_free_slots(db, spot.id) == 0:
        return HTTPException(status_code=409, detail=f"Este lugar ya tiene el máximo de {SPOT_MAX_PHOTOS} fotos (contando las que están en revisión).")
    if is_admin(user):
        return None
    pending = _spot_proposals(db, spot.id)
    if pending and pending[0].uploaded_by != user.get("email"):
        return HTTPException(status_code=409, detail="Otra persona ya mandó fotos de este lugar y están en revisión.")
    return None


def propose_spot_photos(db: Session, spot_id: int, public_ids: list[str], user: dict):
    """Fotos para un lugar publicado sin dueño. Del admin van directo a la
    galería; las demás quedan en revisión, cada una un aporte. Devuelve
    (creadas, pendientes)."""
    from spot_changes import attach_photos  # importa este módulo
    spot = db.query(SpotDB).filter(SpotDB.id == spot_id).first()
    if not spot:
        raise HTTPException(status_code=404, detail="No encontrado")
    # Serializa dos propuestas al mismo tiempo (en SQLite no hace nada).
    db.query(SpotDB.id).filter(SpotDB.id == spot.id).with_for_update().first()
    blocker = spot_proposal_blocker(db, spot, user)
    if blocker:
        raise blocker
    if not public_ids:
        raise HTTPException(status_code=422, detail="Elegí al menos una foto.")
    free = spot_free_slots(db, spot.id)
    if len(public_ids) > free:
        raise HTTPException(status_code=409, detail=f"Entran {free} {'foto' if free == 1 else 'fotos'} más (el máximo es {SPOT_MAX_PHOTOS}).")
    normalized = []
    for raw in public_ids:
        public_id = normalize_public_id(spot.id, raw)
        if not public_id:
            raise HTTPException(status_code=400, detail="Foto con formato inválido")
        if public_id in normalized or is_public_id_used(db, public_id):
            raise HTTPException(status_code=409, detail="Esa foto ya está cargada")
        normalized.append(public_id)

    if is_admin(user):
        attach_photos(db, spot, normalized)
        return normalized, False
    for public_id in normalized:
        photo = ItemPhoto(spot_id=spot.id, cloudinary_public_id=public_id, uploaded_by=user.get("email"))
        db.add(photo)
        db.flush()
        contributions.register(db, "photo", photo, spot, user, True)
    return normalized, True


def publish_spot_photo(db: Session, photo: ItemPhoto):
    """Al aprobarla: pasa a la galería del lugar (al final; la primera queda
    de portada) y deja de ser un aporte suelto."""
    from spot_changes import assert_photo_limit, attach_photos  # importa este módulo
    assert_photo_limit(db, photo.spot_id, 1)
    attach_photos(db, photo.spot, [photo.cloudinary_public_id])
    db.delete(photo)
