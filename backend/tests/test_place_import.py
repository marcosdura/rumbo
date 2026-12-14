"""Importar lugares desde una planilla (place_import.py, POST /admin/spots/import)."""
import pytest

from conftest import ADMIN, as_user
from models import Category, SpotCategory, SpotDB

ADMIN_H = as_user(ADMIN)


@pytest.fixture(autouse=True)
def categories(db):
    for name in ("Camping", "Trekking", "Escalada", "Surf", "Kayak", "Glamping", "Motorhome"):
        db.add(Category(name=name))
    db.commit()


def row(**fields):
    return {"name": "Camping del Arroyo", "category": "camping", "department": "rocha", **fields}


def post(client, rows, **opts):
    return client.post("/admin/spots/import", json={"rows": rows, **opts}, headers=ADMIN_H)


def test_solo_el_admin(client):
    assert client.post("/admin/spots/import", json={"rows": [row()]}).status_code == 401
    assert client.post("/admin/spots/import", json={"rows": [row()]}, headers=as_user("otro@test.com")).status_code == 403


def test_la_vista_previa_no_guarda_y_dice_que_es_cada_fila(client, db, make_spot):
    make_spot(name="Cerro Arequita", category="Trekking")
    res = post(client, [
        row(),
        row(name="CERRO arequita", category="Trekking"),
        row(name="Sin departamento", department="Buenos Aires"),
    ])
    assert res.status_code == 200
    data = res.json()
    assert [r["status"] for r in data["rows"]] == ["nuevo", "existe", "error"]
    assert data["rows"][0]["category"] == "Camping" and data["rows"][0]["department"] == "Rocha"
    assert "no es un departamento de Uruguay" in data["rows"][2]["errors"][0]
    assert data["counts"] == {"nuevo": 1, "existe": 1, "error": 1}
    assert data["created"] == 0
    assert db.query(SpotDB).count() == 1


def test_importar_crea_los_nuevos_en_revision_y_saltea_los_que_existen(client, db, make_spot):
    make_spot(name="Cerro Arequita", category="Trekking")
    res = post(client, [
        row(description="Junto al arroyo.\nCon sombra.", lat="-34,5", lng=-54.1, price=600,
            activities="Kayak, Trekking", pets_allowed="Sí", reservation_required="no", access="Público",
            season_start=11, season_end=3, source="https://www.openstreetmap.org/node/1"),
        row(name="Cerro Arequita", category="Trekking"),
    ], dry_run=False)
    assert res.json()["created"] == 1
    spot = db.query(SpotDB).filter(SpotDB.name == "Camping del Arroyo").one()
    assert (spot.is_approved, spot.owner_email, spot.slug) == (False, ADMIN, "camping-del-arroyo")
    assert (spot.department, spot.lat, spot.lng, spot.price) == ("Rocha", -34.5, -54.1, 600)
    assert spot.description == "Junto al arroyo.\nCon sombra."
    assert (spot.pets_allowed, spot.reservation_required, spot.is_public) == (True, False, True)
    assert (spot.season_start, spot.season_end) == (11, 3)
    cats = {(sc.category.name, sc.is_primary) for sc in db.query(SpotCategory).filter_by(spot_id=spot.id)}
    assert cats == {("Camping", True), ("Kayak", False), ("Trekking", False)}
    # El que ya estaba no se tocó ni se duplicó.
    assert db.query(SpotDB).filter(SpotDB.name.ilike("cerro arequita")).count() == 1


def test_publicar_ya(client, db):
    post(client, [row()], dry_run=False, publish=True)
    assert db.query(SpotDB).one().is_approved is True


def test_con_un_error_no_se_importa_ninguna(client, db):
    res = post(client, [row(), row(name="Otro", category="Paracaidismo")], dry_run=False)
    assert res.json()["counts"]["error"] == 1
    assert res.json()["created"] == 0
    assert db.query(SpotDB).count() == 0


@pytest.mark.parametrize("fields, message", [
    ({"name": ""}, "Falta el nombre"),
    ({"category": ""}, "Falta la categoría"),
    ({"lat": -34.5}, "las dos o ninguna"),
    ({"lat": -54.1, "lng": -34.5}, "fuera de Uruguay"),
    ({"lat": "abc", "lng": -54}, "Latitud: no es un número"),
    ({"pets_allowed": "quizás"}, "Mascotas: tiene que ser sí o no"),
    ({"season_start": 13, "season_end": 2}, "entre 1 y 12"),
    ({"season_start": 3}, "Temporada"),
    ({"access": "a veces"}, "Acceso"),
    ({"activities": "Camping, Parapente"}, "«Parapente» no es una categoría"),
    ({"source": "wikiloc.com/x"}, "Fuente"),
])
def test_errores_por_fila(client, fields, message):
    data = post(client, [row(**fields)]).json()
    assert data["rows"][0]["status"] == "error"
    assert any(message in e for e in data["rows"][0]["errors"]), data["rows"][0]["errors"]


def test_repetido_en_la_planilla(client):
    data = post(client, [row(), row(name="camping del  arroyo")]).json()
    assert [r["status"] for r in data["rows"]] == ["nuevo", "error"]
    assert "Repetido en la planilla" in data["rows"][1]["errors"][0]


def test_el_slug_no_choca_con_otro_lugar(client, db, make_spot):
    # Otro nombre, mismo slug ("Camping del Arroyo!" y "camping-del-arroyo").
    make_spot(name="Camping del Arroyo!", slug="camping-del-arroyo")
    post(client, [row()], dry_run=False)
    assert db.query(SpotDB).filter(SpotDB.name == "Camping del Arroyo").one().slug == "camping-del-arroyo-2"


def test_limites_de_la_planilla(client):
    assert post(client, []).status_code == 422
    assert post(client, [row(name=f"L{i}") for i in range(501)]).status_code == 422


def test_comodidades(client, db):
    from models import Amenity, SpotAmenity
    for name in ("Baños", "Restaurante/bar", "Agua potable"):
        db.add(Amenity(name=name))
    db.commit()
    res = post(client, [row(amenities="banos; Restaurante/bar, Agua potable, Baños")], dry_run=False)
    assert res.json()["created"] == 1
    spot = db.query(SpotDB).one()
    names = {sa.amenity.name for sa in db.query(SpotAmenity).filter_by(spot_id=spot.id)}
    assert names == {"Baños", "Restaurante/bar", "Agua potable"}

    res = post(client, [row(name="Otro", amenities="Baños, Jacuzzi")])
    assert res.json()["rows"][0]["errors"] == ["Comodidades: «Jacuzzi» no es una de las de Rumbo"]
