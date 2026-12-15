"""Edición de spots y pedidos de cambio (SpotChangeRequest).

Un spot ya aprobado no puede cambiar de contenido sin revisión: antes, el
dueño publicaba algo inocuo, esperaba la aprobación y después le cambiaba el
nombre, la descripción o las fotos (bait-and-switch). El criterio:

- SENSITIVE_FIELDS + fotos agregadas → van a un pedido que revisa el admin.
  Mientras tanto el público sigue viendo la versión aprobada.
- INSTANT_FIELDS (contacto, precio, temporada, acceso) → se aplican ya.
- La ubicación (lat y lng) → el dueño la pide y va a revisión como el
  nombre ("location" en el pedido); el admin la cambia directo. El
  departamento sigue siendo solo del admin (ADMIN_ONLY_FIELDS).
- Borrar fotos y elegir la principal siguen siendo instantáneos (no meten
  contenido nuevo) y no pasan por acá.

El admin y los spots todavía no aprobados editan directo: un spot pendiente
igual se va a revisar entero antes de publicarse.
"""
import re
from datetime import datetime, timezone

import cloudinary
import cloudinary.uploader
from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from models import Category, SpotCategory, SpotDB, SpotImage, SpotChangeRequest
from notifications import notify, notify_admin

SENSITIVE_FIELDS = ["name", "description"]
# La ubicación (lat y lng juntas): el dueño pide el cambio y pasa por
# revisión como el nombre; el admin la cambia directo (ADMIN_ONLY_FIELDS).
LOCATION = "location"
INSTANT_FIELDS = ["email", "whatsapp", "instagram", "price", "season_start", "season_end", "is_public", "public_transport",
                  "pets_allowed", "reservation_required", "cell_signal"]
ADMIN_ONLY_FIELDS = ["department", "lat", "lng"]
# Categoría principal y demás actividades, juntas (también solo el admin).
CATEGORIES = "categories"

MAX_PHOTOS = 10


def destroy_cloudinary_images(public_ids):
    """Borra archivos de Cloudinary sin cortar el flujo si alguno falla: un
    huérfano en Cloudinary (queda logueado) es preferible a dejar la base a
    medio actualizar."""
    for public_id in public_ids:
        try:
            result = cloudinary.uploader.destroy(public_id)
            print(f"[Cloudinary] Destruyendo {public_id}: {result}")
        except Exception as e:
            print(f"[Cloudinary] No se pudo destruir {public_id}: {e}")


def is_own_new_photo_id(spot_id: int, public_id: str) -> bool:
    """Formato que arma lib/uploadImage.ts, tal como lo devuelve Cloudinary
    (con o sin el prefijo de carpeta). Ata cada foto a su spot: el dueño no
    puede meter en un pedido, ni mandar a destruir, un archivo de otro."""
    return bool(re.fullmatch(rf"(rumbo/spots/)?{spot_id}/[0-9a-f]{{16}}", public_id))


def get_pending_request(db: Session, spot_id: int):
    return (
        db.query(SpotChangeRequest)
        .filter(SpotChangeRequest.spot_id == spot_id, SpotChangeRequest.status == "pending")
        .first()
    )


def _normalize_text(value):
    # Comparar sin espacios de los bordes: tocar Guardar después de agregar un
    # espacio no debería mandar nada a revisión.
    return (value or "").strip()


def assert_name_available(db: Session, name: str, spot_id: int):
    taken = (
        db.query(SpotDB.id)
        .filter(func.lower(SpotDB.name) == func.lower(name), SpotDB.id != spot_id)
        .first()
    )
    if taken:
        raise HTTPException(status_code=409, detail=f'Ya existe otro lugar llamado "{name}".')


def assert_photo_limit(db: Session, spot_id: int, adding: int):
    current = db.query(SpotImage).filter(SpotImage.spot_id == spot_id).count()
    if current + adding > MAX_PHOTOS:
        sobran = current + adding - MAX_PHOTOS
        raise HTTPException(
            status_code=400,
            detail=(
                f"El límite es {MAX_PHOTOS} fotos por lugar. Tenés {current} y querés agregar {adding}: "
                f"borrá al menos {sobran} para poder subirlas."
            ),
        )


def attach_photos(db: Session, spot: SpotDB, public_ids):
    """Crea las filas de spot_images para fotos ya subidas. Van al final del
    orden; si el spot se quedó sin principal (el dueño borró todas mientras
    el pedido esperaba), la primera nueva pasa a serlo."""
    existing = db.query(SpotImage).filter(SpotImage.spot_id == spot.id).all()
    has_main = any(img.is_main for img in existing)
    next_order = max((img.order or 0 for img in existing), default=-1) + 1
    for i, public_id in enumerate(public_ids):
        db.add(SpotImage(
            spot_id=spot.id,
            cloudinary_public_id=public_id,
            is_main=(not has_main and i == 0),
            order=next_order + i,
        ))


def _validate_new_photos(spot: SpotDB, photos):
    if len(set(photos)) != len(photos):
        raise HTTPException(status_code=422, detail="photos_added tiene public_id repetidos")
    for public_id in photos:
        if not is_own_new_photo_id(spot.id, public_id):
            raise HTTPException(status_code=400, detail="public_id con formato inválido")


def _plan_location(spot: SpotDB, data: dict):
    """[lat, lng] nuevos, o None si no cambia. Las dos juntas y válidas."""
    lat, lng = data.get("lat"), data.get("lng")
    if lat is None or lng is None:
        raise HTTPException(status_code=422, detail="La ubicación necesita latitud y longitud.")
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise HTTPException(status_code=422, detail="Ubicación inválida")
    lat, lng = round(float(lat), 6), round(float(lng), 6)
    if spot.lat is not None and spot.lng is not None and (round(spot.lat, 6), round(spot.lng, 6)) == (lat, lng):
        return None
    return [lat, lng]


def _plan_categories(db: Session, spot: SpotDB, data: dict):
    """(principal, [las demás]) si el admin las cambia; None si quedan igual."""
    if data.get("category") is None and data.get("activities") is None:
        return None
    by_name = {c.name: c for c in db.query(Category).all()}
    current = {sc.category.name for sc in spot.spot_categories if sc.category} | ({spot.category.name} if spot.category else set())
    main = data.get("category") or (spot.category.name if spot.category else None)
    extras = data["activities"] if data.get("activities") is not None else current
    unknown = [n for n in [main, *extras] if n not in by_name]
    if unknown:
        raise HTTPException(status_code=422, detail=f"«{unknown[0]}» no es una categoría." if unknown[0] else "Falta la categoría.")
    names = {main, *extras}
    if spot.category and main == spot.category.name and names == current:
        return None
    return by_name[main], [by_name[n] for n in sorted(names - {main})]


def _set_categories(spot: SpotDB, main: Category, extras: list[Category]):
    """La principal va en spots.category_id y en spot_categories (is_primary)."""
    wanted = {main.id, *(c.id for c in extras)}
    for row in list(spot.spot_categories):
        if row.category_id in wanted:
            row.is_primary = row.category_id == main.id
            wanted.discard(row.category_id)
        else:
            spot.spot_categories.remove(row)
    for category_id in sorted(wanted):
        spot.spot_categories.append(SpotCategory(category_id=category_id, is_primary=category_id == main.id))
    spot.category = main


def plan_spot_edit(db: Session, spot: SpotDB, data: dict, admin: bool) -> dict:
    """Decide qué pasa con cada campo, sin escribir nada. Lo usa el PATCH
    real y también el dry_run del frontend, que arma con esto el aviso
    "esto va a revisión / esto se aplica ya" — así la clasificación vive en
    un solo lugar y el frontend no tiene una copia que se pueda desincronizar.

    Devuelve {"apply": {campo: valor}, "pending": {campo: {"from", "to"}},
    "photos_added": [...]}. Valida todo antes de que se escriba nada: si algo
    falla (409, límite de fotos), no se aplica ni siquiera lo instantáneo.
    """
    photos = data.get("photos_added") or []
    _validate_new_photos(spot, photos)

    allowed = SENSITIVE_FIELDS + INSTANT_FIELDS + (ADMIN_ONLY_FIELDS if admin else [])
    goes_to_review = spot.is_approved and not admin

    apply, pending = {}, {}
    for field in allowed:
        if field not in data:
            continue
        value = data[field]
        if field in SENSITIVE_FIELDS:
            value = _normalize_text(value)
            if value == _normalize_text(getattr(spot, field)):
                continue
            if field == "name":
                if not value:
                    raise HTTPException(status_code=422, detail="El nombre no puede quedar vacío.")
                assert_name_available(db, value, spot.id)
            if field == "description" and not value:
                raise HTTPException(status_code=422, detail="La descripción no puede quedar vacía.")
            if goes_to_review:
                pending[field] = {"from": getattr(spot, field), "to": value}
                continue
        elif value == getattr(spot, field):
            # El dashboard manda el formulario entero: sin esto, el aviso
            # diría "se aplica ya: email, WhatsApp, ..." aunque no se tocaron.
            continue
        apply[field] = value

    if not admin and ("lat" in data or "lng" in data):
        location = _plan_location(spot, data)
        if location is not None:
            if goes_to_review:
                pending[LOCATION] = {"from": [spot.lat, spot.lng], "to": location}
            else:
                apply["lat"], apply["lng"] = location

    if admin:
        categories = _plan_categories(db, spot, data)
        if categories is not None:
            apply[CATEGORIES] = categories

    if photos:
        assert_photo_limit(db, spot.id, len(photos))

    if goes_to_review and (pending or photos) and get_pending_request(db, spot.id):
        raise HTTPException(
            status_code=409,
            detail="Ya tenés un cambio en revisión para este lugar. Esperá a que se resuelva o cancelalo.",
        )

    return {"apply": apply, "pending": pending, "photos_added": photos if goes_to_review else [], "photos_direct": [] if goes_to_review else photos}


def execute_spot_edit(db: Session, spot: SpotDB, plan: dict, requested_by: str):
    """Escribe lo que plan_spot_edit decidió. Devuelve el pedido creado (o
    None si no hizo falta ninguno)."""
    for field, value in plan["apply"].items():
        if field == CATEGORIES:
            _set_categories(spot, *value)
            continue
        setattr(spot, field, value)
    if plan["photos_direct"]:
        attach_photos(db, spot, plan["photos_direct"])

    request = None
    if plan["pending"] or plan["photos_added"]:
        changes = dict(plan["pending"])
        if plan["photos_added"]:
            changes["photos_added"] = plan["photos_added"]
        request = SpotChangeRequest(spot_id=spot.id, requested_by=requested_by, status="pending", changes=changes)
        db.add(request)
        notify_admin(db, "admin_change_request", f"Pedido de cambio en «{spot.name}»", body=requested_by)

    try:
        db.commit()
    except IntegrityError:
        # Carrera con otro request que creó el pedido pendiente entre el
        # chequeo de plan_spot_edit y este commit (el índice único parcial).
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Ya tenés un cambio en revisión para este lugar. Esperá a que se resuelva o cancelalo.",
        )
    return request


def apply_request_to_spot(db: Session, request: SpotChangeRequest):
    """Vuelca el contenido del pedido sobre el spot (al aprobar, o al
    desaprobar el spot entero). No hace commit."""
    spot = request.spot
    for field in SENSITIVE_FIELDS:
        if field in request.changes:
            setattr(spot, field, request.changes[field]["to"])
    if LOCATION in request.changes:
        spot.lat, spot.lng = request.changes[LOCATION]["to"]
    attach_photos(db, spot, request.changes.get("photos_added", []))


def unpublish_spot(db: Session, spot: SpotDB, by: str):
    """Un spot aprobado vuelve a no publicado. Si tenía un pedido de cambio
    abierto, el pedido se vuelca sobre el spot: desde ahora sus ediciones van
    directo (un spot no publicado se revisa entero antes de volver), y el
    pedido quedaría colgado con datos viejos."""
    if spot.is_approved:
        pending = get_pending_request(db, spot.id)
        if pending:
            apply_request_to_spot(db, pending)
            close_request(pending, "approved", by=by)
            # No es una aprobación real que el dueño tenga que ver.
            pending.owner_dismissed_at = pending.resolved_at
    spot.is_approved = False


def reject_spot(db: Session, spot: SpotDB, reason: str, by: str):
    """Rechazar un spot nuevo o despublicar uno aprobado, con el motivo que
    ve el dueño (que corrige y lo reenvía). No hace commit."""
    was_published = spot.is_approved
    unpublish_spot(db, spot, by)
    spot.rejection_reason = reason.strip()
    spot.rejected_at = datetime.now(timezone.utc)
    notify(
        db, spot.owner_email, "spot_rejected",
        f"Tu lugar «{spot.name}» fue despublicado" if was_published else f"Tu lugar «{spot.name}» no fue aprobado",
        body=f"Motivo: {spot.rejection_reason}. Corregilo y volvé a enviarlo.",
        link=f"/dashboard/spots/{spot.id}",
    )


def close_request(request: SpotChangeRequest, status: str, by: str, reason: str = None):
    request.status = status
    request.resolved_at = datetime.now(timezone.utc)
    request.resolved_by = by
    request.reject_reason = reason


def request_photos(request: SpotChangeRequest):
    return list((request.changes or {}).get("photos_added", []))


def serialize_request(request: SpotChangeRequest) -> dict:
    return {
        "id": request.id,
        "spot_id": request.spot_id,
        "status": request.status,
        "changes": request.changes,
        "reject_reason": request.reject_reason,
        "created_at": request.created_at.isoformat() if request.created_at else None,
        "resolved_at": request.resolved_at.isoformat() if request.resolved_at else None,
    }


def owner_visible_request(db: Session, spot_id: int):
    """Lo que el dueño tiene que ver en su dashboard: el pedido pendiente, o
    si no hay, el último resuelto por el admin que todavía no cerró. Los
    cancelados por él mismo no se muestran."""
    return owner_visible_requests(db, [spot_id]).get(spot_id)


def owner_visible_requests(db: Session, spot_ids: list[int]) -> dict:
    """owner_visible_request de varios lugares en dos consultas (antes /profile
    hacía dos por cada lugar del dueño)."""
    if not spot_ids:
        return {}
    out = {}
    pending = (
        db.query(SpotChangeRequest)
        .filter(SpotChangeRequest.spot_id.in_(spot_ids), SpotChangeRequest.status == "pending")
        .order_by(SpotChangeRequest.id)
        .all()
    )
    for r in pending:
        out.setdefault(r.spot_id, r)
    rest = [i for i in spot_ids if i not in out]
    if rest:
        resolved = (
            db.query(SpotChangeRequest)
            .filter(
                SpotChangeRequest.spot_id.in_(rest),
                SpotChangeRequest.status.in_(["approved", "rejected"]),
            )
            .order_by(SpotChangeRequest.resolved_at.desc())
            .all()
        )
        # Solo el más reciente de cada lugar: si ese ya se cerró, un aviso más
        # viejo que quedó sin cerrar no tiene que reaparecer.
        latest = {}
        for r in resolved:
            latest.setdefault(r.spot_id, r)
        out.update({sid: r for sid, r in latest.items() if r.owner_dismissed_at is None})
    return out
