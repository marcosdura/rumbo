"""Buscar cerca de una localidad (localities.py): el buscador sugiere
ciudades, pueblos y balnearios (GET /localities/suggest) y la búsqueda trae
los lugares a menos de NEAR_RADIUS_KM (GET /spots?near=)."""
import localities
from spot_search import distance_km

# La Pedrera (Rocha), en data/localidades.json.
PEDRERA = (-34.5915, -54.12686)


def names(client, url, **params):
    r = client.get(url, params=params)
    assert r.status_code == 200, r.text
    return [s["name"] for s in r.json()]


def test_la_lista_tiene_slugs_unicos_y_coordenadas_en_uruguay():
    items, by_slug, _ = localities._all()
    assert len(items) > 1000
    assert len(by_slug) == len(items)
    for loc in items:
        assert -35.2 <= loc["lat"] <= -29.9 and -58.6 <= loc["lng"] <= -52.9, loc
        assert loc["kind"] in localities.KIND_RANK
    # Repetida en dos departamentos: el pueblo de Rocha se queda con el
    # nombre corto; el paraje de Cerro Largo lleva el departamento.
    assert localities.find("la-pedrera")["department"] == "Rocha"
    assert localities.find("la-pedrera-cerro-largo")["department"] == "Cerro Largo"


def test_sugerencias_sin_tildes_primero_las_que_empiezan_asi(client):
    found = client.get("/localities/suggest", params={"q": "piriapolis"}).json()
    assert found[0]["name"] == "Piriápolis" and found[0]["department"] == "Maldonado"
    assert set(found[0]) == {"slug", "name", "department", "kind", "lat", "lng"}

    found = client.get("/localities/suggest", params={"q": "punta del"}).json()
    assert 0 < len(found) <= localities.SUGGEST_LIMIT
    # Entre las que empiezan igual, primero las más grandes.
    assert [f["name"] for f in found[:2]] == ["Punta del Este", "Punta del Diablo"]
    # Una palabra que empieza así va antes que lo que solo la contiene.
    found = client.get("/localities/suggest", params={"q": "pedr"}).json()
    assert "La Pedrera" in [f["name"] for f in found[:2]]

    # Mismo nombre y tipo en dos departamentos: primero la más poblada (el
    # buscador elige la primera si se escribe el nombre entero).
    found = client.get("/localities/suggest", params={"q": "la paloma"}).json()
    assert [f["slug"] for f in found[:2]] == ["la-paloma-rocha", "la-paloma-durazno"]

    assert client.get("/localities/suggest", params={"q": "zzzz"}).json() == []
    assert client.get("/localities/suggest", params={"q": "a"}).status_code == 422


def test_una_localidad_por_su_slug(client):
    r = client.get("/localities/la-pedrera")
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "La Pedrera" and body["radius_km"] == localities.NEAR_RADIUS_KM
    assert "max-age" in r.headers["cache-control"]
    assert client.get("/localities/no-existe").status_code == 404


def test_cerca_de_una_localidad_los_mas_cercanos_primero(client, make_spot):
    lat, lng = PEDRERA
    make_spot(name="Camping El Ceibo", slug="ceibo", lat=lat + 0.03, lng=lng)          # ~3 km
    make_spot(name="Playa del Barco", slug="barco", lat=lat - 0.005, lng=lng + 0.005)  # <1 km
    make_spot(name="Cabo Polonio", slug="cabo", lat=-34.4005, lng=-53.7886)            # ~37 km
    make_spot(name="Cerro Arequita", slug="arequita", lat=-34.28, lng=-55.26)          # en Lavalleja
    make_spot(name="Sin ubicación", slug="sin")

    assert names(client, "/spots", near="la-pedrera", sort="distance") == ["Playa del Barco", "Camping El Ceibo"]
    assert sorted(names(client, "/spots/pins", near="la-pedrera")) == ["Camping El Ceibo", "Playa del Barco"]
    # Con otro orden, los mismos.
    assert names(client, "/spots", near="la-pedrera", sort="name") == ["Camping El Ceibo", "Playa del Barco"]
    # Con los demás filtros.
    assert names(client, "/spots", near="la-pedrera", q="ceibo") == ["Camping El Ceibo"]
    assert names(client, "/spots", near="la-pedrera", activity="Surf") == []
    # Una que no conocemos: nada, no todo Uruguay.
    assert names(client, "/spots", near="no-existe") == []
    # "distance" sin localidad no rompe: el orden de siempre.
    assert len(names(client, "/spots", sort="distance")) == 5


def test_el_radio_es_el_de_la_distancia_real(client, make_spot):
    lat, lng = PEDRERA
    # En la esquina del recuadro: adentro del recuadro, fuera del círculo.
    d = localities.NEAR_RADIUS_KM / 111.0 * 0.9
    make_spot(name="Esquina", slug="esquina", lat=lat + d, lng=lng + d / 0.82)
    make_spot(name="Borde", slug="borde", lat=lat + localities.NEAR_RADIUS_KM / 111.0 * 0.95, lng=lng)
    assert distance_km(lat, lng, lat + d, lng + d / 0.82) > localities.NEAR_RADIUS_KM
    assert names(client, "/spots", near="la-pedrera") == ["Borde"]
