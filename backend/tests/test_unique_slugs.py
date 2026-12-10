"""Dos nombres distintos pueden dar el mismo slug ("Camping Sol" y "Camping
sol!"). La columna de los lugares es única: crear el segundo era un 500 al
final de todo el formulario, y check-name decía que el nombre estaba libre."""
from models import Category
from slugs import unique_slug
from tests.conftest import ADMIN, OWNER, as_user


def camping(db):
    cat = Category(name="Camping")
    db.add(cat)
    db.commit()
    return cat


def create(client, cat, name):
    body = {"name": name, "description": "Lindo", "department": "Rocha", "category_id": cat.id}
    return client.post("/spots", json=body, headers=as_user(OWNER))


def test_unique_slug_suma_un_numero_y_tiene_un_nombre_si_queda_vacio():
    taken = {"sendero", "sendero-2"}
    assert unique_slug("Sendero!", taken.__contains__, "ruta") == "sendero-3"
    assert unique_slug("Otro", taken.__contains__, "ruta") == "otro"
    assert unique_slug("🔥🔥", taken.__contains__, "ruta") == "ruta"


def test_check_name_avisa_si_solo_cambian_signos_o_mayusculas(client, make_spot):
    make_spot(name="Camping del Sol", slug="camping-del-sol")
    for name in ["Camping del Sol", "camping del sol", "Camping del Sol!", "CAMPING  DEL  SOL"]:
        assert client.get("/spots/check-name", params={"name": name}).json() == {"exists": True}, name
    assert client.get("/spots/check-name", params={"name": "Camping del Mar"}).json() == {"exists": False}


def test_crear_un_lugar_con_el_slug_de_otro_no_es_un_500(client, db):
    cat = camping(db)
    first = create(client, cat, "Duplicado Total")
    second = create(client, cat, "Duplicado total!")
    assert first.status_code == second.status_code == 200, second.text
    assert first.json()["slug"] == "duplicado-total"
    assert second.json()["slug"] == "duplicado-total-2"


def test_aprobar_un_lugar_sin_slug_no_choca(client, db, make_spot):
    make_spot(name="Laguna", slug="laguna")
    spot = make_spot(name="Laguna!", slug=None, approved=False)
    r = client.patch(f"/admin/spots/{spot.id}/approve", params={"approved": True}, headers=as_user(ADMIN))
    assert r.status_code == 200, r.text
    db.refresh(spot)
    assert spot.slug == "laguna-2"
