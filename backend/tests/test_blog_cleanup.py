"""Las fotos del blog que ya no usa ninguna nota (blog_cleanup.py)."""
from datetime import datetime, timedelta, timezone

import blog
import blog_cleanup
import uploads

NOW = datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc)
OLD = (NOW - timedelta(days=3)).isoformat().replace("+00:00", "Z")
NEW = (NOW - timedelta(hours=2)).isoformat().replace("+00:00", "Z")


def _post(**fields):
    return {"title": "Refugios", "category": "refugios", "status": "draft", "blocks": [{"type": "text", "text": "Hola"}], **fields}


def run(db, resources):
    destroyed: list[str] = []
    result = blog_cleanup.cleanup_blog_orphans(db, now=NOW, list_resources=lambda: resources, destroy=destroyed.extend)
    return result, destroyed


def test_borra_solo_las_viejas_que_ninguna_nota_usa(db):
    blog.save_post(db, _post(
        cover_image="rumbo/blog/tapa",
        blocks=[
            {"type": "image", "image": "rumbo/blog/foto"},
            {"type": "gallery", "images": [{"image": "rumbo/blog/galeria"}]},
            {"type": "video", "url": "https://www.instagram.com/reel/C1a2b3/", "title": "Reel", "cover": "rumbo/blog/portada"},
        ],
        map={"points": [{"id": "frey", "name": "Frey", "type": "refugio", "lat": -41.1, "lng": -71.4, "image": "rumbo/blog/punto"}]},
    ))
    db.commit()
    resources = [{"public_id": f"rumbo/blog/{n}", "created_at": OLD} for n in ("tapa", "foto", "galeria", "portada", "punto", "sacada")]
    resources.append({"public_id": "rumbo/blog/recien-subida", "created_at": NEW})
    # Fuera de rumbo/blog/ no se toca nunca.
    resources.append({"public_id": "rumbo/spots/1/abc", "created_at": OLD})
    result, destroyed = run(db, resources)
    assert destroyed == ["rumbo/blog/sacada"]
    assert result == {"destroyed": 1, "in_use": 5}


def test_las_fotos_de_un_borrador_tambien_cuentan(db):
    blog.save_post(db, _post(cover_image="rumbo/blog/tapa"))
    db.commit()
    assert run(db, [{"public_id": "rumbo/blog/tapa", "created_at": OLD}])[1] == []


def test_sin_fecha_no_se_borra(db):
    assert run(db, [{"public_id": "rumbo/blog/x"}])[1] == []


def test_sin_credenciales_de_cloudinary_no_hace_nada(monkeypatch):
    monkeypatch.delenv("CLOUDINARY_API_KEY", raising=False)
    assert uploads.run_blog_cleanup() is None
