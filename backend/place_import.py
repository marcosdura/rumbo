"""Importar lugares desde una planilla (solo el admin, "Importar lugares" en
su panel). Cualquier categoría: un camping, un sendero, una zona de
escalada, una playa para surfear.

El navegador lee el Excel o el CSV y manda cada fila con los nombres de
campo de acá (lib/placeImport.ts). Todo se valida acá, fila por fila: la
respuesta dice cuál es nueva, cuál ya existe y qué le falta a cada una.
Con dry_run no se guarda nada (la vista previa antes de importar).

- Un lugar que ya existe (mismo nombre, sin importar mayúsculas ni tildes)
  no se toca: se saltea. Así reimportar la misma planilla no duplica ni pisa
  lo que se corrigió a mano.
- Los nuevos quedan en revisión ("Lugares nuevos"), salvo que se pida
  publicarlos ya. Son del admin (owner_email), como los que carga él.
- "Comodidades": los nombres de la tabla amenities (Baños, Ducha, Parrillero…)
  separados por coma o punto y coma (no por barra: "Restaurante/bar" es uno).
"""
import math
import re
import unicodedata
from typing import Any

from sqlalchemy.orm import Session

from models import Amenity, Category, SpotAmenity, SpotCategory, SpotDB
from slugs import spot_slug_taken, unique_slug
from uruguay import DEPARTMENTS, LAT_RANGE, LNG_RANGE

MAX_ROWS = 500

YES = {"si", "s", "yes", "y", "true", "1", "x"}
NO = {"no", "n", "false", "0"}

FIELDS = (
    "name", "category", "department", "description", "lat", "lng", "activities", "price",
    "email", "instagram", "whatsapp", "pets_allowed", "reservation_required", "cell_signal",
    "access", "season_start", "season_end", "source", "amenities",
)


def fold(text: str) -> str:
    """Para comparar: minúsculas, sin tildes y sin espacios de más."""
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    return " ".join(text.lower().split())


def _text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return " ".join(str(value).split())


def _number(value: Any, label: str, errors: list[str]) -> float | None:
    s = _text(value)
    if not s:
        return None
    try:
        n = float(s.replace(",", "."))
    except ValueError:
        errors.append(f"{label}: no es un número")
        return None
    if not math.isfinite(n):
        errors.append(f"{label}: no es un número")
        return None
    return n


def _integer(value: Any, label: str, lo: int, hi: int, errors: list[str]) -> int | None:
    n = _number(value, label, errors)
    if n is None:
        return None
    if not n.is_integer() or not lo <= n <= hi:
        errors.append(f"{label}: tiene que ser un número entero entre {lo} y {hi}")
        return None
    return int(n)


def _yes_no(value: Any, label: str, errors: list[str]) -> bool | None:
    s = fold(_text(value))
    if not s or s in ("no se", "nose", "?"):
        return None
    if s in YES:
        return True
    if s in NO:
        return False
    errors.append(f"{label}: tiene que ser sí o no")
    return None


def _limited(value: Any, label: str, max_len: int, errors: list[str], multiline: bool = False) -> str | None:
    # La descripción conserva los renglones; lo demás, en una línea.
    s = str(value or "").strip() if multiline else _text(value)
    if not s:
        return None
    if len(s) > max_len:
        errors.append(f"{label}: demasiado largo (máximo {max_len})")
        return None
    return s


def check_row(raw: dict, categories: dict[str, Category], amenities: dict[str, Amenity] | None = None) -> tuple[dict, list[str]]:
    """Los campos del lugar, validados, y lo que está mal."""
    errors: list[str] = []
    name = _text(raw.get("name"))
    if not name:
        errors.append("Falta el nombre")
    elif len(name) > 200:
        errors.append("Nombre: demasiado largo (máximo 200)")

    category_name = _text(raw.get("category"))
    category = categories.get(fold(category_name)) if category_name else None
    if not category_name:
        errors.append("Falta la categoría")
    elif not category:
        errors.append(f"Categoría «{category_name}»: tiene que ser una de {', '.join(c.name for c in categories.values())}")

    department_name = _text(raw.get("department"))
    department = next((d for d in DEPARTMENTS if fold(d) == fold(department_name)), None)
    if not department_name:
        errors.append("Falta el departamento")
    elif not department:
        errors.append(f"Departamento «{department_name}»: no es un departamento de Uruguay")

    lat = _number(raw.get("lat"), "Latitud", errors)
    lng = _number(raw.get("lng"), "Longitud", errors)
    if (lat is None) != (lng is None):
        errors.append("Coordenadas: van latitud y longitud, las dos o ninguna")
    elif lat is not None and lng is not None:
        if not (LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LNG_RANGE[0] <= lng <= LNG_RANGE[1]):
            errors.append("Coordenadas: quedan fuera de Uruguay (¿latitud y longitud al revés?)")
        lat, lng = round(lat, 6), round(lng, 6)

    activities: list[Category] = []
    for part in re.split(r"[,;/]", _text(raw.get("activities"))):
        part = part.strip()
        if not part:
            continue
        extra = categories.get(fold(part))
        if not extra:
            errors.append(f"Otras actividades: «{part}» no es una categoría")
        elif extra is not category and extra not in activities:
            activities.append(extra)

    spot_amenities: list[Amenity] = []
    for part in re.split(r"[,;]", _text(raw.get("amenities"))):
        part = part.strip()
        if not part:
            continue
        amenity = (amenities or {}).get(fold(part))
        if not amenity:
            errors.append(f"Comodidades: «{part}» no es una de las de Rumbo")
        elif amenity not in spot_amenities:
            spot_amenities.append(amenity)

    access = fold(_text(raw.get("access")))
    is_public = None
    if access in ("publico", "publica"):
        is_public = True
    elif access in ("privado", "privada"):
        is_public = False
    elif access:
        errors.append("Acceso: tiene que ser público o privado")

    season_start = _integer(raw.get("season_start"), "Temporada desde (mes)", 1, 12, errors)
    season_end = _integer(raw.get("season_end"), "Temporada hasta (mes)", 1, 12, errors)
    if (season_start is None) != (season_end is None):
        errors.append("Temporada: van los dos meses (desde y hasta) o ninguno")

    source = _text(raw.get("source"))
    if source and not re.match(r"^https?://", source):
        errors.append("Fuente: tiene que ser un link (http o https)")

    data = {
        "name": name,
        "category": category,
        "activities": activities,
        "amenities": spot_amenities,
        "department": department,
        "description": _limited(raw.get("description"), "Descripción", 3000, errors, multiline=True) or "",
        "lat": lat,
        "lng": lng,
        "price": _integer(raw.get("price"), "Precio", 0, 1_000_000, errors),
        "email": _limited(raw.get("email"), "Email", 254, errors),
        "instagram": _limited(raw.get("instagram"), "Instagram", 100, errors),
        "whatsapp": _limited(raw.get("whatsapp"), "WhatsApp", 30, errors),
        "pets_allowed": _yes_no(raw.get("pets_allowed"), "Mascotas", errors),
        "reservation_required": _yes_no(raw.get("reservation_required"), "Reserva", errors),
        "cell_signal": _yes_no(raw.get("cell_signal"), "Señal", errors),
        "is_public": is_public,
        "season_start": season_start,
        "season_end": season_end,
    }
    return data, errors


def _unique_slug(db: Session, name: str, taken: set[str]) -> str:
    slug = unique_slug(name, lambda s: s in taken or spot_slug_taken(db, s), "lugar")
    taken.add(slug)
    return slug


def import_places(db: Session, rows: list[dict], *, owner_email: str, publish: bool, dry_run: bool) -> dict:
    """Valida todas las filas y, si no es dry_run y ninguna tiene errores,
    crea las nuevas (sin commit). Devuelve el estado de cada fila."""
    categories = {fold(c.name): c for c in db.query(Category).order_by(Category.id).all()}
    amenities = {fold(a.name): a for a in db.query(Amenity).order_by(Amenity.id).all() if a.name}
    existing = {fold(name) for (name,) in db.query(SpotDB.name).all() if name}
    seen: dict[str, int] = {}
    results = []
    for i, raw in enumerate(rows):
        data, errors = check_row(raw if isinstance(raw, dict) else {}, categories, amenities)
        key = fold(data["name"])
        status = "nuevo"
        if key and key in seen:
            errors.append(f"Repetido en la planilla (fila {seen[key] + 1} de datos)")
        elif key:
            seen[key] = i
        if errors:
            status = "error"
        elif key in existing:
            status = "existe"
        results.append({"row": i, "name": data["name"], "status": status, "errors": errors, "data": data})

    counts = {s: sum(1 for r in results if r["status"] == s) for s in ("nuevo", "existe", "error")}
    created = 0
    if not dry_run and counts["error"] == 0:
        taken: set[str] = set()
        for r in results:
            if r["status"] != "nuevo":
                continue
            d = r["data"]
            spot = SpotDB(
                name=d["name"], description=d["description"], department=d["department"],
                category_id=d["category"].id, lat=d["lat"], lng=d["lng"], price=d["price"],
                email=d["email"], instagram=d["instagram"], whatsapp=d["whatsapp"],
                pets_allowed=d["pets_allowed"], reservation_required=d["reservation_required"],
                cell_signal=d["cell_signal"], is_public=d["is_public"],
                season_start=d["season_start"], season_end=d["season_end"],
                owner_email=owner_email, is_approved=publish, slug=_unique_slug(db, d["name"], taken),
            )
            db.add(spot)
            db.flush()
            db.add(SpotCategory(spot_id=spot.id, category_id=d["category"].id, is_primary=True))
            for extra in d["activities"]:
                db.add(SpotCategory(spot_id=spot.id, category_id=extra.id, is_primary=False))
            for amenity in d["amenities"]:
                db.add(SpotAmenity(spot_id=spot.id, amenity_id=amenity.id))
            created += 1

    return {
        "counts": counts,
        "created": created,
        "rows": [
            {"row": r["row"], "name": r["name"], "status": r["status"], "errors": r["errors"],
             "category": r["data"]["category"].name if r["data"]["category"] else None,
             "department": r["data"]["department"]}
            for r in results
        ],
    }
