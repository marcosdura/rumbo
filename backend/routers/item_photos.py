from typing import Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import item_photos
from auth import get_current_user_required
from database import get_db
from limiter import limiter
from spot_changes import destroy_cloudinary_images

router = APIRouter(tags=["photos"])


class PhotosCreate(BaseModel):
    # "spot": las primeras fotos de un lugar que no tiene (target_id es el lugar).
    target: Literal["trekking_route", "climbing_sector", "climbing_route", "review", "spot"]
    target_id: int
    # Los public_id que devolvió Cloudinary ("rumbo/spots/{spot_id}/{16 hex}").
    # El tope de cada destino lo valida item_photos.
    public_ids: list[str] = Field(min_length=1, max_length=item_photos.MAX_SPOT_PROPOSAL)


@router.post("/photos")
@limiter.limit("10/minute")
def add_photos(request: Request, body: PhotosCreate, db: Session = Depends(get_db), user: dict = Depends(get_current_user_required)):
    """Fotos de una ruta de trekking, un sector o una vía (item_photos.py).
    Todas pasan por revisión, salvo las del admin."""
    if body.target == "spot":
        public_ids, pending = item_photos.propose_spot_photos(db, body.target_id, body.public_ids, user)
        db.commit()
        return {"pending": pending, "photos": [{"cloudinary_public_id": p} for p in public_ids]}
    created = item_photos.add_photos(db, body.target, body.target_id, body.public_ids, user)
    db.commit()
    return {
        "pending": any(not p.is_approved for p in created),
        "photos": [{"id": p.id, "cloudinary_public_id": p.cloudinary_public_id} for p in created],
    }


@router.delete("/photos/{photo_id}")
@limiter.limit("30/minute")
def remove_photo(request: Request, photo_id: int, db: Session = Depends(get_db), user: dict = Depends(get_current_user_required)):
    """El dueño del lugar o el admin (item_photos.owner_remove)."""
    public_id = item_photos.owner_remove(db, photo_id, user)
    db.commit()
    destroy_cloudinary_images([public_id])
    return {"ok": True}
