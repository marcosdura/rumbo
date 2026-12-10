from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session, joinedload

import contributions
import item_photos
from auth import get_current_admin_user, get_current_user, get_current_user_required, is_admin
from database import get_db
from limiter import limiter
from models import Contribution, SpotDB
from schemas import ContributionReject

router = APIRouter(tags=["contributions"])


def _spot_summary(spot: SpotDB) -> dict:
    return {
        "id": spot.id,
        "name": spot.name,
        "slug": spot.slug,
        "department": spot.department,
        "category": spot.category,
        "owner_email": spot.owner_email,
    }


# -------- Quien mira un spot --------

@router.get("/spots/{spot_id}/viewer")
def spot_viewer(spot_id: int, db: Session = Depends(get_db), user: dict | None = Depends(get_current_user)):
    """Lo que la página pública de un spot necesita saber de quien la mira:
    si es el dueño (para el acceso a "Administrar" y "Agregar una ruta") y
    qué aportes suyos están en revisión ahí (para que no los cargue dos
    veces creyendo que no se guardaron). La página se genera en el servidor
    sin sesión: esto lo pide el navegador aparte. Sin sesión, todo vacío."""
    spot = db.query(SpotDB).filter(SpotDB.id == spot_id).first()
    if not spot:
        raise HTTPException(status_code=404, detail="Spot not found")
    # Un lugar sin dueño recibe fotos de cualquiera: si alguien ya mandó
    # ("mine" / "other") y cuántas entran todavía.
    open_to_photos = item_photos.open_to_photos(spot)
    photos = {
        "photo_proposal": item_photos.spot_proposal_state(db, spot, user) if open_to_photos else None,
        "photo_slots": item_photos.spot_free_slots(db, spot.id) if open_to_photos else 0,
    }
    if not user:
        return {"is_owner": False, "is_admin": False, "pending": [], **photos}
    pending = (
        db.query(Contribution)
        .filter(
            Contribution.spot_id == spot_id,
            Contribution.author_email == user.get("email"),
            Contribution.status == "pending",
        )
        .order_by(Contribution.created_at.asc())
        .all()
    )
    return {
        "is_owner": spot.owner_email == user.get("email"),
        "is_admin": is_admin(user),
        "pending": [{"id": c.id, "kind": c.kind, "title": c.title} for c in pending],
        **photos,
    }


# -------- Autor --------

@router.get("/contributions/mine")
def my_contributions(db: Session = Depends(get_db), user: dict = Depends(get_current_user_required)):
    """Para "Tus aportes" en /profile: los pendientes, y los aprobados o
    rechazados que el autor todavía no cerró. Los retirados no se muestran."""
    rows = (
        db.query(Contribution)
        .options(joinedload(Contribution.spot).joinedload(SpotDB.category))
        .filter(
            Contribution.author_email == user.get("email"),
            Contribution.status.in_(["pending", "approved", "rejected"]),
            Contribution.author_dismissed_at.is_(None),
        )
        .order_by(Contribution.created_at.desc())
        .all()
    )
    return [{**contributions.serialize(db, c), "spot": _spot_summary(c.spot)} for c in rows]


def _own_contribution(db: Session, contribution_id: int, user: dict) -> Contribution:
    contribution = db.query(Contribution).filter(Contribution.id == contribution_id).first()
    # 404 también si es ajeno: no confirmar que existe.
    if not contribution or contribution.author_email != user.get("email"):
        raise HTTPException(status_code=404, detail="Aporte no encontrado")
    return contribution


@router.post("/contributions/{contribution_id}/withdraw")
@limiter.limit("20/minute")
def withdraw_contribution(request: Request, contribution_id: int, db: Session = Depends(get_db), user: dict = Depends(get_current_user_required)):
    contribution = _own_contribution(db, contribution_id, user)
    if contribution.status != "pending":
        raise HTTPException(status_code=409, detail="Este aporte ya fue revisado.")
    photos = contributions.discard(db, contribution, "withdrawn", by=user.get("email"))
    db.commit()
    contributions.destroy_cloudinary_images(photos)
    return {"ok": True}


@router.post("/contributions/{contribution_id}/dismiss")
@limiter.limit("30/minute")
def dismiss_contribution(request: Request, contribution_id: int, db: Session = Depends(get_db), user: dict = Depends(get_current_user_required)):
    contribution = _own_contribution(db, contribution_id, user)
    if contribution.status == "pending":
        raise HTTPException(status_code=409, detail="Este aporte todavía está en revisión.")
    contribution.author_dismissed_at = datetime.now(timezone.utc)
    db.commit()
    return {"ok": True}


# -------- Admin --------

@router.get("/admin/contributions")
def list_pending_contributions(db: Session = Depends(get_db), admin: dict = Depends(get_current_admin_user)):
    rows = (
        db.query(Contribution)
        .options(joinedload(Contribution.spot).joinedload(SpotDB.category))
        .filter(Contribution.status == "pending")
        .order_by(Contribution.created_at.asc())
        .all()
    )
    return [
        {**contributions.serialize(db, c, with_item=True), "author_email": c.author_email, "spot": _spot_summary(c.spot)}
        for c in rows
    ]


def _pending_or_404(db: Session, contribution_id: int) -> Contribution:
    contribution = db.query(Contribution).filter(Contribution.id == contribution_id).first()
    if not contribution:
        raise HTTPException(status_code=404, detail="Aporte no encontrado")
    if contribution.status != "pending":
        raise HTTPException(status_code=409, detail="Este aporte ya fue resuelto.")
    return contribution


@router.post("/admin/contributions/{contribution_id}/approve")
@limiter.limit("60/minute")
def approve_contribution(request: Request, contribution_id: int, db: Session = Depends(get_db), admin: dict = Depends(get_current_admin_user)):
    contribution = _pending_or_404(db, contribution_id)
    contributions.approve(db, contribution, by=admin.get("email"))
    db.commit()
    return contributions.serialize(db, contribution)


@router.post("/admin/contributions/{contribution_id}/reject")
@limiter.limit("60/minute")
def reject_contribution(request: Request, contribution_id: int, body: ContributionReject, db: Session = Depends(get_db), admin: dict = Depends(get_current_admin_user)):
    contribution = _pending_or_404(db, contribution_id)
    reason = (body.reason or "").strip() or None
    photos = contributions.discard(db, contribution, "rejected", by=admin.get("email"), reason=reason)
    db.commit()
    # Después del commit, como en el resto: si el destroy falla, queda un
    # huérfano en Cloudinary (logueado) y no una fila apuntando a nada.
    contributions.destroy_cloudinary_images(photos)
    return contributions.serialize(db, contribution)
