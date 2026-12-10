import re
from typing import Callable


def generate_slug(name: str) -> str:
    slug = name.lower().strip()
    slug = re.sub(r'[áàäâ]', 'a', slug)
    slug = re.sub(r'[éèëê]', 'e', slug)
    slug = re.sub(r'[íìïî]', 'i', slug)
    slug = re.sub(r'[óòöô]', 'o', slug)
    slug = re.sub(r'[úùüû]', 'u', slug)
    slug = re.sub(r'[ñ]', 'n', slug)
    slug = re.sub(r'[^a-z0-9\s-]', '', slug)
    slug = re.sub(r'[\s]+', '-', slug)
    slug = re.sub(r'-+', '-', slug)
    return slug.strip('-')


def unique_slug(name: str, taken: Callable[[str], bool], fallback: str) -> str:
    """El slug del nombre, con -2, -3… si ya está usado (taken). Dos
    nombres distintos pueden dar el mismo ("Sendero" y "Sendero!"), y un
    nombre sin letras ni números da vacío: entonces, fallback."""
    base = generate_slug(name) or fallback
    slug, n = base, 2
    while taken(slug):
        slug = f"{base}-{n}"
        n += 1
    return slug


def spot_slug_taken(db, slug: str) -> bool:
    """¿Lo usa otro lugar (publicado o no)? La columna es única: repetirlo
    era un 500 al guardar."""
    from models import SpotDB  # acá adentro: los scripts usan este módulo sin base
    return db.query(SpotDB.id).filter(SpotDB.slug == slug).first() is not None


def unique_child_slug(db, model, spot_id: int, name: str, fallback: str) -> str:
    """El de una ruta o un sector, único dentro de su lugar: su página es
    /spots/<lugar>/rutas/<slug>, y con dos iguales ("Sendero" y "Sendero!")
    la segunda no se podía abrir. Cuenta también las pendientes de revisión."""
    def taken(slug: str) -> bool:
        return db.query(model.id).filter(model.spot_id == spot_id, model.slug == slug)             .execution_options(include_pending=True).first() is not None
    return unique_slug(name, taken, fallback)


def unique_spot_slug(db, name: str) -> str:
    return unique_slug(name, lambda s: spot_slug_taken(db, s), "lugar")
