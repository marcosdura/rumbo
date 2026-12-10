"""GET /spots/nearby: lugares publicados cerca de un punto (agregar-lugar
avisa de posibles duplicados al marcar la ubicación)."""
from spot_search import distance_km


def test_distancia_haversine():
    # Un grado de latitud son ~111 km.
    assert round(distance_km(-34.0, -55.0, -35.0, -55.0)) == 111


def test_devuelve_los_publicados_a_menos_de_un_km_ordenados(client, make_spot):
    make_spot(name="Camping del Arroyo", lat=-34.5000, lng=-55.0000)
    make_spot(name="Cabañas del Lago", lat=-34.5050, lng=-55.0000)    # ~556 m
    make_spot(name="Lejos", lat=-34.6000, lng=-55.0000)               # ~11 km
    r = client.get("/spots/nearby", params={"lat": -34.5001, "lng": -55.0})
    assert [s["name"] for s in r.json()] == ["Camping del Arroyo", "Cabañas del Lago"]
    assert r.json()[0]["distance_m"] < 20
    assert r.json()[0]["category"] == "Camping"


def test_no_muestra_los_pendientes_ni_los_sin_ubicacion(client, make_spot):
    make_spot(name="Pendiente", approved=False, lat=-34.5, lng=-55.0)
    make_spot(name="Sin ubicacion")
    assert client.get("/spots/nearby", params={"lat": -34.5, "lng": -55.0}).json() == []


def test_coordenadas_o_paginas_absurdas_son_un_422_no_un_500(client):
    for params in [{"lat": "inf", "lng": 0}, {"lat": "1e309", "lng": "1e309"}, {"lat": "nan", "lng": 0}, {"lat": 95, "lng": 0}]:
        assert client.get("/spots/nearby", params=params).status_code == 422, params
    assert client.get("/spots", params={"offset": 9223372036854775808}).status_code == 422
    assert client.get("/reviews/1", params={"offset": 9223372036854775808}).status_code == 422
