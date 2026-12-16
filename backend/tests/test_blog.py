"""El blog (blog.py, routers/blog.py, blog_import.py)."""
import json

import pytest
from fastapi import HTTPException

import blog
import blog_import
from models import BlogPost


def _post(**fields):
    return {
        "title": "Refugios del sur",
        "category": "refugios",
        "status": "published",
        "blocks": [{"type": "text", "text": "Hola"}],
        **fields,
    }


FREE = {"id": "frey", "name": "Refugio Frey", "type": "refugio", "lat": -41.18, "lng": -71.47}
TRACK = {"id": "ida", "name": "Ida", "points": [[-41.17, -71.44, 1000], [-41.18, -71.47, 1700]]}


def _detail(detail_fn):
    with pytest.raises(HTTPException) as e:
        detail_fn()
    assert e.value.status_code == 422
    return e.value.detail


# ─── Validación ─────────────────────────────────────────────────────────────

def test_clean_post_rearma_los_bloques_con_sus_campos_conocidos():
    data = blog.clean_post(_post(blocks=[
        {"type": "heading", "level": 3, "text": " Día 1 ", "onclick": "alert(1)"},
        {"type": "tip", "text": "Llevá agua"},
    ]))
    assert data["slug"] == "refugios-del-sur"
    assert data["blocks"] == [
        {"type": "heading", "level": 3, "text": "Día 1"},
        {"type": "tip", "tone": "tip", "title": None, "text": "Llevá agua"},
    ]
    assert data["map"] is None


def test_mapa_con_lugar_de_rumbo_punto_libre_y_recorrido():
    data = blog.clean_post(_post(
        map={"points": [{"id": "a", "spot_id": 3}, FREE], "tracks": [TRACK]},
        blocks=[{"type": "point", "point": "frey"}, {"type": "gpx", "track": "ida"}],
    ))
    spot, free = data["map"]["points"]
    assert spot == {"id": "a", "spot_id": 3, "note": None}
    assert (free["name"], free["type"], free["lat"]) == ("Refugio Frey", "refugio", -41.18)
    track = data["map"]["tracks"][0]
    # Distancia y desnivel los calcula el backend: lo que mande el navegador no cuenta.
    assert track["distance_km"] > 2 and track["elevation_gain"] == 700


def test_un_recorrido_puede_estar_lejos_de_cualquier_lugar():
    # A diferencia de route_tracks: el blog cubre lugares que Rumbo no tiene.
    far = {**TRACK, "points": [[10.0, 10.0, None], [10.1, 10.1, None]]}
    assert blog.clean_map({"points": [], "tracks": [far]})["tracks"][0]["distance_km"] > 0


@pytest.mark.parametrize("fields, message", [
    ({"category": "otra"}, "Categoría"),
    ({"status": "listo"}, "Estado"),
    ({"blocks": []}, "contenido"),
    ({"blocks": [{"type": "script"}]}, "tipo desconocido"),
    ({"blocks": [{"type": "point", "point": "nada"}]}, "no está en el mapa"),
    ({"blocks": [{"type": "gpx", "track": "nada"}]}, "no está en el mapa"),
    ({"blocks": [{"type": "image", "image": "../../etc"}]}, "foto inválida"),
    ({"map": {"points": [{**FREE, "lat": 200}]}}, "latitud"),
    ({"map": {"points": [FREE, {**FREE}]}}, "mismo id"),
    ({"map": {"points": [{**FREE, "url": "javascript:alert(1)"}]}}, "http"),
    ({"map": {"points": [{**FREE, "id": "Con Espacios"}]}}, "id inválido"),
    ({"blocks": [{"type": "video", "url": "https://vimeo.com/123", "title": "x"}]}, "YouTube"),
])
def test_clean_post_rechaza(fields, message):
    assert message in _detail(lambda: blog.clean_post(_post(**fields)))


@pytest.mark.parametrize("url, platform, video_id", [
    ("https://www.youtube.com/watch?v=abcdefghijk&t=10", "youtube", "abcdefghijk"),
    ("https://youtu.be/abcdefghijk", "youtube", "abcdefghijk"),
    ("https://m.youtube.com/shorts/abcdefghijk", "youtube", "abcdefghijk"),
    ("https://www.instagram.com/reel/C1a2b3c4d5/", "instagram", "C1a2b3c4d5"),
    ("https://instagram.com/rumbo.app/reel/C1a2b3c4d5", "instagram", "C1a2b3c4d5"),
    ("https://www.instagram.com/p/C1a2b3c4d5/?igsh=xyz", "instagram", "C1a2b3c4d5"),
])
def test_videos_de_youtube_e_instagram(url, platform, video_id):
    block = blog.clean_post(_post(blocks=[{"type": "video", "url": url, "title": "Mirá"}]))["blocks"][0]
    assert (block["platform"], block["video_id"], block["url"]) == (platform, video_id, url)


def test_un_link_falso_de_youtube_no_pasa():
    assert blog.youtube_id("https://youtube.com.evil.com/watch?v=abcdefghijk") is None
    assert blog.instagram_id("https://notinstagram.com/reel/C1a2b3c4d5") is None


# ─── Guardar ────────────────────────────────────────────────────────────────

def test_save_post_crea_y_despues_reemplaza_por_slug(db):
    first = blog.save_post(db, _post(status="draft"))
    db.commit()
    assert first.published_at is None
    blog.save_post(db, _post(summary="Nuevo resumen"))
    db.commit()
    posts = db.query(BlogPost).all()
    assert len(posts) == 1
    assert posts[0].summary == "Nuevo resumen" and posts[0].published_at is not None and posts[0].updated_at is not None


def test_la_fecha_de_publicacion_no_cambia_al_editar(db):
    post = blog.save_post(db, _post())
    db.commit()
    when = post.published_at
    blog.save_post(db, _post(title="Refugios del sur", summary="Otra"))
    db.commit()
    db.refresh(post)
    assert post.published_at == when


# ─── Lectura pública ────────────────────────────────────────────────────────

def test_lista_solo_publicadas_y_de_la_mas_nueva(client, db):
    blog.save_post(db, _post(title="Vieja"))
    db.commit()
    blog.save_post(db, _post(title="Nueva", category="consejos"))
    blog.save_post(db, _post(title="Borrador", status="draft"))
    db.commit()
    res = client.get("/blog/posts")
    assert res.status_code == 200
    assert [p["title"] for p in res.json()] == ["Nueva", "Vieja"]
    assert "blocks" not in res.json()[0]
    assert [p["title"] for p in client.get("/blog/posts", params={"category": "consejos"}).json()] == ["Nueva"]
    assert client.get("/blog/posts", params={"category": "nada"}).status_code == 422


def test_un_borrador_da_404(client, db):
    blog.save_post(db, _post(status="draft"))
    db.commit()
    assert client.get("/blog/posts/refugios-del-sur").status_code == 404
    assert client.get("/blog/posts/no-existe").status_code == 404


def test_la_nota_trae_sus_lugares_y_saca_los_que_no_estan_publicados(client, db, make_spot):
    visible = make_spot(name="Cerro Arequita", category="Trekking", lat=-34.28, lng=-55.26)
    oculto = make_spot(name="Oculto", approved=False)
    blog.save_post(db, _post(
        map={"points": [{"id": "a", "spot_id": visible.id}, {"id": "b", "spot_id": oculto.id}, FREE], "tracks": []},
        blocks=[
            {"type": "point", "point": "a"}, {"type": "point", "point": "b"}, {"type": "point", "point": "frey"},
            {"type": "spot", "spot_id": oculto.id}, {"type": "text", "text": "Fin"},
        ],
    ))
    db.commit()
    data = client.get("/blog/posts/refugios-del-sur").json()
    assert [p["id"] for p in data["map"]["points"]] == ["a", "frey"]
    assert [b.get("point") or b["type"] for b in data["blocks"]] == ["a", "frey", "text"]
    spot = data["spots"][str(visible.id)]
    assert (spot["name"], spot["slug"], spot["lat"]) == ("Cerro Arequita", "cerro-arequita", -34.28)
    # Como en los listados: nada de datos de personas.
    assert "owner_email" not in spot
    assert data["points_count"] == 3 and data["reading_minutes"] == 1


def test_relacionadas_de_la_misma_categoria(client, db):
    for title, category in [("Uno", "refugios"), ("Dos", "refugios"), ("Tres", "consejos")]:
        blog.save_post(db, _post(title=title, category=category))
    db.commit()
    assert [p["title"] for p in client.get("/blog/posts/uno").json()["related"]] == ["Dos"]


# ─── blog_import ────────────────────────────────────────────────────────────

def test_importar_nombrando_lugares_por_slug(db, make_spot, tmp_path):
    spot = make_spot(name="Cerro Arequita")
    path = tmp_path / "nota.json"
    path.write_text(json.dumps(_post(
        map={"points": [{"id": "a", "spot": "cerro-arequita"}]},
        blocks=[{"type": "point", "point": "a"}, {"type": "spot", "spot": "cerro-arequita"}],
    )), encoding="utf-8")
    post = blog_import.import_file(db, str(path))
    assert post.map["points"][0]["spot_id"] == spot.id
    assert post.blocks[1] == {"type": "spot", "spot_id": spot.id}


def test_importar_con_un_slug_que_no_existe_avisa(db):
    raw = _post(blocks=[{"type": "spot", "spot": "no-existe"}])
    assert "no-existe" in _detail(lambda: blog_import.resolve_spot_slugs(db, raw))


# ─── El editor (admin) ──────────────────────────────────────────────────────

from conftest import ADMIN, as_user  # noqa: E402

ADMIN_H = as_user(ADMIN)


def test_el_editor_es_solo_del_admin(client):
    assert client.get("/admin/blog/posts").status_code == 401
    assert client.get("/admin/blog/posts", headers=as_user("otro@test.com")).status_code == 403
    assert client.post("/admin/blog/posts", json=_post(), headers=as_user("otro@test.com")).status_code == 403
    assert client.post("/admin/blog/preview", json=_post(), headers=as_user("otro@test.com")).status_code == 403
    assert client.get("/admin/blog/can-upload", headers=as_user("otro@test.com")).status_code == 403
    assert client.get("/admin/blog/can-upload", headers=ADMIN_H).status_code == 204


def test_crear_editar_y_borrar_una_nota(client, db):
    res = client.post("/admin/blog/posts", json=_post(status="draft"), headers=ADMIN_H)
    assert res.status_code == 201
    post = res.json()
    assert (post["slug"], post["status"], post["published_at"]) == ("refugios-del-sur", "draft", None)
    # El borrador está en la lista del admin pero no en la pública.
    assert [p["title"] for p in client.get("/admin/blog/posts", headers=ADMIN_H).json()] == ["Refugios del sur"]
    assert client.get("/blog/posts").json() == []

    res = client.put(f"/admin/blog/posts/{post['id']}", json=_post(slug="otro-link", status="published"), headers=ADMIN_H)
    assert res.status_code == 200
    assert res.json()["slug"] == "otro-link" and res.json()["published_at"]
    assert client.get("/blog/posts/otro-link").status_code == 200

    assert client.delete(f"/admin/blog/posts/{post['id']}", headers=ADMIN_H).status_code == 204
    assert client.get(f"/admin/blog/posts/{post['id']}", headers=ADMIN_H).status_code == 404
    assert db.query(BlogPost).count() == 0


def test_dos_notas_no_pueden_tener_el_mismo_link(client):
    first = client.post("/admin/blog/posts", json=_post(), headers=ADMIN_H).json()
    assert client.post("/admin/blog/posts", json=_post(), headers=ADMIN_H).status_code == 409
    other = client.post("/admin/blog/posts", json=_post(title="Otra"), headers=ADMIN_H).json()
    res = client.put(f"/admin/blog/posts/{other['id']}", json=_post(title="Otra", slug=first["slug"]), headers=ADMIN_H)
    assert res.status_code == 409
    # Guardar la misma nota con su propio link no choca.
    assert client.put(f"/admin/blog/posts/{first['id']}", json=_post(), headers=ADMIN_H).status_code == 200


def test_un_error_de_validacion_dice_que_falta(client):
    res = client.post("/admin/blog/posts", json=_post(blocks=[{"type": "point", "point": "nada"}]), headers=ADMIN_H)
    assert res.status_code == 422
    assert "nada" in res.json()["detail"]


def test_para_editar_trae_los_nombres_de_sus_lugares(client, make_spot):
    visible = make_spot(name="Cerro Arequita")
    oculto = make_spot(name="Oculto", approved=False)
    raw = _post(map={"points": [{"id": "a", "spot_id": visible.id}, {"id": "b", "spot_id": oculto.id}]})
    post = client.post("/admin/blog/posts", json=raw, headers=ADMIN_H).json()
    data = client.get(f"/admin/blog/posts/{post['id']}", headers=ADMIN_H).json()
    assert len(data["map"]["points"]) == 2
    assert data["spots"][str(visible.id)]["name"] == "Cerro Arequita"
    assert data["spots"][str(visible.id)]["available"] is True
    assert data["spots"][str(oculto.id)]["available"] is False


def test_la_vista_previa_valida_sin_guardar(client, db, make_spot):
    visible = make_spot(name="Cerro Arequita")
    raw = _post(
        map={"points": [{"id": "a", "spot_id": visible.id}, {"id": "b", "spot_id": 9999}, FREE], "tracks": [TRACK]},
        blocks=[{"type": "point", "point": "b"}, {"type": "gpx", "track": "ida"}],
    )
    res = client.post("/admin/blog/preview", json=raw, headers=ADMIN_H)
    assert res.status_code == 200
    data = res.json()
    assert db.query(BlogPost).count() == 0
    assert [p["id"] for p in data["map"]["points"]] == ["a", "frey"]
    assert data["missing_spots"] == [9999]
    # El bloque del lugar que no se ve se saca, como en la nota publicada.
    assert data["blocks"] == [{"type": "gpx", "track": "ida"}]
    assert data["map"]["tracks"][0]["elevation_gain"] == 700
    assert client.post("/admin/blog/preview", json=_post(category="nada"), headers=ADMIN_H).status_code == 422


# ─── Fase 4: guías del lugar y guardar todos ────────────────────────────────

def test_las_guias_de_un_lugar(client, db, make_spot):
    arequita = make_spot(name="Cerro Arequita")
    otro = make_spot(name="Otro")
    blog.save_post(db, _post(title="En el mapa", map={"points": [{"id": "a", "spot_id": arequita.id}]}))
    blog.save_post(db, _post(title="En una tarjeta", blocks=[{"type": "spot", "spot_id": arequita.id}]))
    blog.save_post(db, _post(title="Borrador", status="draft", blocks=[{"type": "spot", "spot_id": arequita.id}]))
    blog.save_post(db, _post(title="De otro", blocks=[{"type": "spot", "spot_id": otro.id}]))
    db.commit()
    found = client.get("/blog/posts", params={"spot": arequita.id}).json()
    assert sorted(p["title"] for p in found) == ["En el mapa", "En una tarjeta"]


def test_guardar_una_guia_aparte_de_los_favoritos(client, db):
    from models import BlogSave, Favorite
    blog.save_post(db, _post(title="Uno"))
    blog.save_post(db, _post(title="Dos"))
    db.commit()
    me = as_user("ana@test.com")
    assert client.post("/blog/posts/uno/save", headers=me).json() == {"saved": True}
    assert client.post("/blog/posts/dos/save", headers=me).status_code == 200
    # Otra vez: no es un error ni la duplica.
    assert client.post("/blog/posts/uno/save", headers=me).status_code == 200
    assert db.query(BlogSave).count() == 2
    # La última guardada primero; los favoritos de lugares no se tocan.
    assert [p["title"] for p in client.get("/blog/saved", headers=me).json()] == ["Dos", "Uno"]
    assert db.query(Favorite).count() == 0
    # Cada uno ve las suyas.
    assert client.get("/blog/saved", headers=as_user("otro@test.com")).json() == []

    assert client.delete("/blog/posts/uno/save", headers=me).json() == {"saved": False}
    assert [p["title"] for p in client.get("/blog/saved", headers=me).json()] == ["Dos"]


def test_guardar_pide_sesion_y_una_nota_publicada(client, db):
    blog.save_post(db, _post(title="Borrador", status="draft"))
    db.commit()
    assert client.post("/blog/posts/borrador/save").status_code == 401
    assert client.get("/blog/saved").status_code == 401
    assert client.post("/blog/posts/borrador/save", headers=as_user("ana@test.com")).status_code == 404
    assert client.post("/blog/posts/no-existe/save", headers=as_user("ana@test.com")).status_code == 404


def test_una_guia_guardada_que_pasa_a_borrador_o_se_borra(client, db):
    from models import BlogSave
    post = blog.save_post(db, _post(title="Uno"))
    db.commit()
    me = as_user("ana@test.com")
    client.post("/blog/posts/uno/save", headers=me)
    # A borrador: deja de verse en la lista (y vuelve si se publica otra vez).
    client.put(f"/admin/blog/posts/{post.id}", json=_post(title="Uno", status="draft"), headers=ADMIN_H)
    assert client.get("/blog/saved", headers=me).json() == []
    # Borrada: se va también de lo guardado.
    client.delete(f"/admin/blog/posts/{post.id}", headers=ADMIN_H)
    assert db.query(BlogSave).count() == 0


def test_borrar_la_cuenta_borra_sus_guias_guardadas(client, db, make_user):
    from models import BlogSave
    make_user("ana@test.com")
    blog.save_post(db, _post(title="Uno"))
    db.commit()
    client.post("/blog/posts/uno/save", headers=as_user("ana@test.com"))
    assert client.delete("/users/me", headers=as_user("ana@test.com")).status_code == 200
    assert db.query(BlogSave).count() == 0


def test_las_guias_de_un_lugar_siguen_los_cambios_de_la_nota(client, db, make_spot):
    from models import BlogPostSpot
    arequita, otro = make_spot(name="Cerro Arequita"), make_spot(name="Otro")
    post = client.post("/admin/blog/posts", json=_post(title="Uno", blocks=[{"type": "spot", "spot_id": arequita.id}]), headers=ADMIN_H).json()
    assert [p["title"] for p in client.get("/blog/posts", params={"spot": arequita.id}).json()] == ["Uno"]
    # Editada: ahora nombra otro lugar.
    client.put(f"/admin/blog/posts/{post['id']}", json=_post(title="Uno", blocks=[{"type": "spot", "spot_id": otro.id}]), headers=ADMIN_H)
    assert client.get("/blog/posts", params={"spot": arequita.id}).json() == []
    assert [p["title"] for p in client.get("/blog/posts", params={"spot": otro.id}).json()] == ["Uno"]
    # Borrada: no queda nada.
    client.delete(f"/admin/blog/posts/{post['id']}", headers=ADMIN_H)
    assert db.query(BlogPostSpot).count() == 0


# ─── El blog frente al nicho: ficha, info práctica, preguntas, programar ────

def test_ficha_tecnica_y_autor(client):
    raw = _post(facts={"difficulty": "moderada", "duration": "2 días", "route_type": "travesia", "season": "Nov a abril"}, author="Marcos")
    post = client.post("/admin/blog/posts", json=raw, headers=ADMIN_H).json()
    assert post["facts"] == {"difficulty": "moderada", "duration": "2 días", "route_type": "travesia", "season": "Nov a abril"}
    assert post["author"] == "Marcos"
    card = client.get("/blog/posts").json()[0]
    assert card["facts"]["difficulty"] == "moderada" and card["author"] == "Marcos"
    # Vacía no se guarda.
    assert blog.clean_facts({"difficulty": "", "duration": " "}) is None


@pytest.mark.parametrize("facts, message", [
    ({"difficulty": "imposible"}, "Dificultad"),
    ({"route_type": "teletransporte"}, "Tipo de recorrido"),
])
def test_ficha_invalida(facts, message):
    assert message in _detail(lambda: blog.clean_post(_post(facts=facts)))


def test_info_practica_y_preguntas_frecuentes():
    data = blog.clean_post(_post(blocks=[
        {"type": "info", "how_to_get": "Bus a Villa Catedral", "parking": None, "water": "En los refugios", "x": 1},
        {"type": "faq", "items": [{"q": "¿Hay que reservar?", "a": "En temporada alta, sí."}]},
    ]))
    info, faq = data["blocks"]
    assert info["how_to_get"] == "Bus a Villa Catedral" and info["water"] == "En los refugios" and "x" not in info
    assert faq == {"type": "faq", "items": [{"q": "¿Hay que reservar?", "a": "En temporada alta, sí."}]}
    assert "vacía" in _detail(lambda: blog.clean_post(_post(blocks=[{"type": "info"}])))
    assert "entre 1" in _detail(lambda: blog.clean_post(_post(blocks=[{"type": "faq", "items": []}])))


def test_una_nota_programada_no_se_ve_hasta_su_fecha(client, db):
    from datetime import datetime, timedelta, timezone
    future = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    post = client.post("/admin/blog/posts", json=_post(title="Mañana", publish_at=future), headers=ADMIN_H).json()
    assert client.get("/blog/posts").json() == []
    assert client.get("/blog/posts/manana").status_code == 404
    assert client.get("/admin/blog/posts", headers=ADMIN_H).json()[0]["scheduled"] is True
    # Llega la fecha: se ve.
    past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
    client.put(f"/admin/blog/posts/{post['id']}", json=_post(title="Mañana", publish_at=past), headers=ADMIN_H)
    assert [p["title"] for p in client.get("/blog/posts").json()] == ["Mañana"]
    assert "Fecha de publicación inválida" in _detail(lambda: blog.clean_post(_post(publish_at="ayer")))


def test_link_de_vista_previa_de_un_borrador(client):
    post = client.post("/admin/blog/posts", json=_post(title="Secreto", status="draft"), headers=ADMIN_H).json()
    assert client.post(f"/admin/blog/posts/{post['id']}/preview-link", headers=as_user("otro@test.com")).status_code == 403
    token = client.post(f"/admin/blog/posts/{post['id']}/preview-link", headers=ADMIN_H).json()["token"]
    # El mismo link cada vez, salvo que se pida uno nuevo.
    assert client.post(f"/admin/blog/posts/{post['id']}/preview-link", headers=ADMIN_H).json()["token"] == token
    res = client.get(f"/blog/preview/{token}")
    assert res.status_code == 200 and res.json()["title"] == "Secreto" and res.json()["status"] == "draft"
    nuevo = client.post(f"/admin/blog/posts/{post['id']}/preview-link?nuevo=1", headers=ADMIN_H).json()["token"]
    assert nuevo != token
    assert client.get(f"/blog/preview/{token}").status_code == 404
    assert client.get("/blog/preview/corto").status_code == 404


def test_la_lectura_cuenta_la_info_y_las_preguntas(db):
    post = blog.save_post(db, _post(blocks=[
        # 20 + 180 palabras por pregunta, dos veces, y 70 de info: 470 ≈ 2 min.
        {"type": "faq", "items": [{"q": "palabra " * 20, "a": "palabra " * 180}] * 2},
        {"type": "info", "how_to_get": "palabra " * 70},
    ]))
    assert blog.reading_minutes(post) == 2


def test_subir_una_nota_en_un_archivo_entra_como_borrador(client, db, make_spot):
    spot = make_spot(name="Cerro Arequita", slug="cerro-arequita")
    raw = _post(status="published", featured=True, publish_at="2020-01-01T00:00:00Z",
                blocks=[{"type": "spot", "spot": "cerro-arequita"}])
    res = client.post("/admin/blog/import", json=raw, headers=ADMIN_H)
    assert res.status_code == 201
    post = res.json()
    assert (post["status"], post["featured"], post["published_at"]) == ("draft", False, None)
    assert post["blocks"] == [{"type": "spot", "spot_id": spot.id}]
    assert client.get("/blog/posts").json() == []
    # No pisa la que ya está (podría tener cambios a mano).
    assert client.post("/admin/blog/import", json=raw, headers=ADMIN_H).status_code == 409


def test_subir_una_nota_solo_el_admin_y_con_lugares_que_existen(client):
    assert client.post("/admin/blog/import", json=_post(), headers=as_user("otro@test.com")).status_code == 403
    res = client.post("/admin/blog/import", json=_post(blocks=[{"type": "spot", "spot": "no-esta"}]), headers=ADMIN_H)
    assert res.status_code == 422 and "no-esta" in res.json()["detail"]
    assert client.post("/admin/blog/import", json=_post(blocks="x"), headers=ADMIN_H).status_code == 422
