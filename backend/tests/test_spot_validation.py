"""Lo que el formulario ya no deja cargar, pero pegándole a la API sí: un
nombre sin letras (slug vacío, una tarjeta que lleva a un 404), el mes 13
("abre en undefined"), un lugar en París (achicaba el mapa de la búsqueda),
"Camping en Narnia", precio negativo, WhatsApp "abc". Y el dueño de un lugar
publicado lo cambiaba al instante, sin revisión."""
import pytest

from models import Category
from tests.conftest import OWNER, as_user

BASE = {"name": "Camping del Sol", "description": "Lindo", "department": "Rocha"}


@pytest.fixture
def camping(db):
    cat = Category(name="Camping")
    db.add(cat)
    db.commit()
    return cat


def create(client, camping, **fields):
    return client.post("/spots", json={**BASE, "category_id": camping.id, **fields}, headers=as_user(OWNER))


@pytest.mark.parametrize("fields, message", [
    ({"name": "   "}, "letras o números"),
    ({"name": "🔥🔥"}, "letras o números"),
    ({"description": "  "}, "descripción"),
    ({"department": "Narnia"}, "departamento"),
    ({"season_start": 13, "season_end": 2}, None),
    ({"season_start": 0, "season_end": 99}, None),
    ({"price": -500}, None),
    ({"price": 10**20}, None),
    ({"lat": 48.85, "lng": 2.35}, None),
    ({"lat": 999, "lng": -999}, None),
    ({"public_transport": "teletransporte"}, None),
    ({"email": "no-es-mail"}, "email"),
    ({"whatsapp": "abc"}, "WhatsApp"),
])
def test_crear_un_lugar_con_datos_absurdos_es_un_422(client, camping, fields, message):
    r = create(client, camping, **fields)
    assert r.status_code == 422, r.text
    if message:
        assert message in str(r.json()["detail"])


def test_los_datos_normales_pasan_y_se_ordenan(client, camping):
    r = create(client, camping, name="  Camping   del Sol ", department="paysandu", email="",
               whatsapp="+598 99 123 456", season_start=11, season_end=3, price=0,
               lat=-34.59, lng=-54.12, public_transport="nose")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["name"] == "Camping del Sol"
    assert body["department"] == "Paysandú"
    assert body["email"] is None


def test_el_dueno_no_publica_al_instante_datos_absurdos(client, make_spot):
    spot = make_spot(name="Los Ceibos", slug="los-ceibos")
    for fields in [{"season_start": 0, "season_end": 99}, {"price": -1}, {"whatsapp": "abc"},
                   {"public_transport": "x"}, {"lat": 0, "lng": 0}]:
        r = client.patch(f"/admin/spots/{spot.id}", json=fields, headers=as_user(OWNER))
        assert r.status_code == 422, (fields, r.text)
    r = client.patch(f"/admin/spots/{spot.id}", json={"description": "   "}, headers=as_user(OWNER))
    assert r.status_code == 422 and "descripción" in r.text


def test_un_lugar_viejo_sin_descripcion_se_puede_seguir_editando(client, make_spot, db):
    # El panel manda todos los campos al guardar: la descripción vacía que ya
    # tenía no puede trabar un cambio de precio.
    spot = make_spot(name="Surf School", slug="surf-school", description="")
    r = client.patch(f"/admin/spots/{spot.id}", json={"description": "", "price": 500}, headers=as_user(OWNER))
    assert r.status_code == 200, r.text
    db.refresh(spot)
    assert spot.price == 500
