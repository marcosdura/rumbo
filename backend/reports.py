"""Reportes: un usuario avisa que algo publicado está mal (información falsa,
contenido ofensivo, spam, fotos que no corresponden, un lugar que cerró).

- Se reportan spots y reseñas (las escuelas de surf y los servicios de
  kayak son spots).
- Solo con sesión; un reporte abierto por persona y cosa reportada; no se
  reporta lo propio.
- Nada se oculta por cantidad de reportes: los reportes solo avisan y
  siempre decide el admin (si no, un grupo podría bajar un lugar ajeno
  reportándolo entre todos).
- El admin descarta, despublica un spot (con motivo, que ve el dueño) o
  borra una reseña. La acción cierra todos los reportes abiertos
  de esa cosa.
- Un error o un cambio sugerido en la información de un lugar con dueño (OWNER_REASONS) también
  le llega al dueño, que es quien lo puede corregir: lo ve en su panel y,
  corregido, lo marca ("Ya lo corregí"); quien avisó se entera. Spam o
  contenido ofensivo, solo el admin.
"""
import item_photos
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from models import Report, Review, SpotDB, User
from ownership import has_owner
from spot_changes import reject_spot
from notifications import notify, notify_admin

REASONS = {
    # Solo para lugares: no hay un error, pero se puede mejorar o actualizar.
    "suggest_change": "Sugerir un cambio",
    "false_info": "Información falsa o engañosa",
    "offensive": "Contenido ofensivo o inapropiado",
    "spam": "Spam o publicidad",
    "wrong_photos": "Fotos que no corresponden",
    "closed": "El lugar ya no existe o cerró",
    "other": "Otro",
}

# Lo que el dueño de un lugar puede corregir (y le llega).
OWNER_REASONS = {"suggest_change", "false_info", "wrong_photos", "closed", "other"}

REVIEW_KINDS = {"review": Review}
TARGET_KINDS = {"spot", *REVIEW_KINDS}

# Qué acciones tiene sentido ofrecer sobre cada cosa reportada.
ACTIONS = {
    "spot": {"dismiss", "unpublish"},
    "review": {"dismiss", "delete"},
}


def get_target(db: Session, kind: str, target_id: int):
    """La cosa reportada, o None si ya no existe (o no está publicada)."""
    if kind == "spot":
        return db.query(SpotDB).filter(SpotDB.id == target_id).first()
    model = REVIEW_KINDS.get(kind)
    if not model:
        raise HTTPException(status_code=422, detail="Tipo de reporte desconocido")
    return db.query(model).filter(model.id == target_id).first()


def spot_of(kind: str, target) -> SpotDB:
    if kind == "spot":
        return target
    return target.spot  # reseña


def is_own(db: Session, kind: str, target, email: str) -> bool:
    if kind == "spot":
        return target.owner_email == email
    user = db.query(User).filter(User.id == target.user_id).first()
    return bool(user and user.email == email)


def create_report(db: Session, user: dict, kind: str, target_id: int, reason: str, comment: str | None) -> Report:
    if kind not in TARGET_KINDS:
        raise HTTPException(status_code=422, detail="Tipo de reporte desconocido")
    if reason not in REASONS:
        raise HTTPException(status_code=422, detail="Motivo desconocido")
    comment = (comment or "").strip() or None
    if reason == "suggest_change" and kind != "spot":
        raise HTTPException(status_code=422, detail="Los cambios se sugieren sobre un lugar.")
    if reason == "suggest_change" and not comment:
        raise HTTPException(status_code=422, detail="Contanos qué cambiarías.")
    if reason == "other" and not comment:
        raise HTTPException(status_code=422, detail="Contanos qué pasa: con \"Otro\" el comentario es obligatorio.")

    target = get_target(db, kind, target_id)
    spot = spot_of(kind, target) if target else None
    # Solo se reporta lo que está publicado (lo que el usuario pudo ver).
    if not target or not spot or not spot.is_approved or spot.owner_deleted_at is not None:
        raise HTTPException(status_code=404, detail="No encontramos lo que querés reportar.")
    email = user.get("email")
    if is_own(db, kind, target, email):
        raise HTTPException(status_code=400, detail="No podés reportar algo tuyo.")

    existing = (
        db.query(Report)
        .filter_by(reporter_email=email, target_kind=kind, target_id=target_id, status="open")
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="Ya lo reportaste: lo estamos revisando.")

    report = Report(
        target_kind=kind, target_id=target_id, spot_id=spot.id,
        reporter_email=email, reason=reason, comment=comment, status="open",
    )
    db.add(report)
    notify_admin(db, "admin_report", "Sugieren un cambio" if reason == "suggest_change" else f"Reporte nuevo: {REASONS[reason]}", body=f"en {spot.name}")
    if kind == "spot" and reason in OWNER_REASONS and has_owner(spot):
        suggestion = reason == "suggest_change"
        body = f"«{comment}»" if suggestion else REASONS[reason] + (f": «{comment}»" if comment else "")
        notify(db, spot.owner_email, "spot_error_reported", f"{'Sugirieron un cambio' if suggestion else 'Avisaron un error'} en {spot.name}",
               body=body, link=f"/dashboard/spots/{spot.id}")
    db.commit()
    return report


def owner_reports(db: Session, spot: SpotDB) -> list[dict]:
    """Los avisos de error abiertos de un lugar, para su dueño: sin quién los
    mandó."""
    rows = (
        db.query(Report)
        .filter(Report.target_kind == "spot", Report.target_id == spot.id, Report.status == "open",
                Report.reason.in_(OWNER_REASONS))
        .order_by(Report.created_at.asc(), Report.id).all()
    )
    return [{
        "id": r.id, "reason": r.reason, "reason_label": REASONS[r.reason], "comment": r.comment,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    } for r in rows]


def mark_fixed(db: Session, spot: SpotDB, report_id: int, user: dict):
    """El dueño (o el admin) corrigió lo que avisaron: se cierra el aviso y
    quien lo mandó se entera."""
    report = (
        db.query(Report)
        .filter(Report.id == report_id, Report.target_kind == "spot", Report.target_id == spot.id,
                Report.reason.in_(OWNER_REASONS))
        .first()
    )
    if not report:
        raise HTTPException(status_code=404, detail="No encontramos ese aviso.")
    if report.status != "open":
        raise HTTPException(status_code=409, detail="Ese aviso ya estaba cerrado.")
    report.status = "actioned"
    report.resolution = "fixed"
    report.resolved_at = datetime.now(timezone.utc)
    report.resolved_by = user.get("email")
    notify(db, report.reporter_email, "report_fixed", f"Hicieron el cambio que sugeriste en {spot.name}" if report.reason == "suggest_change" else f"Corrigieron lo que avisaste en {spot.name}",
           body="¡Gracias por avisar!", link=f"/spots/{spot.slug}" if spot.slug else None)


def notify_review_deleted(db: Session, review):
    """El admin borró una reseña: su autor se entera (sin el detalle de quién
    la reportó)."""
    user = db.query(User).filter(User.id == review.user_id).first()
    if user:
        notify(db, user.email, "review_deleted", "Se eliminó una reseña tuya",
               body="No cumplía con las normas de la comunidad.", link="/reviews")


def describe_target(db: Session, kind: str, target) -> dict:
    """Lo que el admin necesita ver de la cosa reportada."""
    if target is None:
        return {"exists": False}
    spot = spot_of(kind, target)
    data = {
        "exists": True,
        "spot": {"id": spot.id, "name": spot.name, "slug": spot.slug, "is_approved": spot.is_approved},
    }
    if kind == "spot":
        data.update(title=target.name, owner_email=target.owner_email)
    else:
        user = db.query(User).filter(User.id == target.user_id).first()
        data.update(
            title=f"Reseña de {user.name if user and user.name else 'un usuario'}",
            rating=target.rating, comment=target.comment,
            owner_email=user.email if user else None,
        )
    return data


def close_reports(db: Session, kind: str, target_id: int, status: str, resolution: str, by: str):
    now = datetime.now(timezone.utc)
    (
        db.query(Report)
        .filter_by(target_kind=kind, target_id=target_id, status="open")
        .update({"status": status, "resolution": resolution, "resolved_at": now, "resolved_by": by}, synchronize_session=False)
    )


def resolve(db: Session, admin: dict, kind: str, target_id: int, action: str, reason: str | None):
    """Devuelve los public_id de Cloudinary a destruir después del commit."""
    if kind not in ACTIONS:
        raise HTTPException(status_code=422, detail="Tipo de reporte desconocido")
    if action not in ACTIONS[kind]:
        raise HTTPException(status_code=422, detail="Esa acción no aplica a esto.")
    open_count = db.query(Report).filter_by(target_kind=kind, target_id=target_id, status="open").count()
    if not open_count:
        raise HTTPException(status_code=404, detail="No hay reportes abiertos sobre esto.")

    by = admin.get("email")
    photos = []
    if action == "dismiss":
        close_reports(db, kind, target_id, "dismissed", "dismissed", by)
        return photos

    target = get_target(db, kind, target_id)
    if target is None:
        # Ya no existe (lo borró su autor, por ejemplo): no hay nada que hacer.
        close_reports(db, kind, target_id, "dismissed", "dismissed", by)
        return photos

    if action == "unpublish":
        if not (reason or "").strip():
            raise HTTPException(status_code=422, detail="Escribí el motivo: es lo que va a ver el dueño.")
        reject_spot(db, target, reason, by=by)
        close_reports(db, kind, target_id, "actioned", "unpublished", by)
    else:  # delete
        notify_review_deleted(db, target)
        # Su foto se va con ella (también de Cloudinary, después del commit):
        # antes quedaba para siempre y su aporte seguía pendiente.
        photos += item_photos.photos_for_deleted(db, "review_id", [target.id], by)
        db.delete(target)
        close_reports(db, kind, target_id, "actioned", "deleted", by)
    return photos
