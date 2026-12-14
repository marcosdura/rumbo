"""El dueño del lugar (o el admin) borra rutas, sectores y vías,
aprobados o en revisión."""
from conftest import ADMIN, OTHER, OWNER, as_user, every
from models import ClimbingRoute, ClimbingSector, Contribution, Route

def contribution(db, kind):
    return db.query(Contribution).filter_by(kind=kind).one()


# -------- Rutas de trekking --------

def test_duenio_borra_una_ruta_aprobada(client, db, make_spot):
    spot = make_spot()
    route = Route(spot_id=spot.id, name="Sendero")
    db.add(route)
    db.commit()
    assert client.delete(f"/routes/{route.id}", headers=as_user(OWNER)).status_code == 200
    assert every(db, Route).count() == 0


def test_borrar_una_ruta_pendiente_retira_su_aporte(client, db, make_spot):
    spot = make_spot()
    route_id = client.post("/routes/", json={"spot_id": spot.id, "name": "Nueva"}, headers=as_user(OWNER)).json()["id"]
    assert client.delete(f"/routes/{route_id}", headers=as_user(OWNER)).status_code == 200
    assert contribution(db, "trekking_route").status == "withdrawn"


def test_otro_usuario_no_borra_rutas(client, db, make_spot):
    spot = make_spot()
    route = Route(spot_id=spot.id, name="Sendero")
    db.add(route)
    db.commit()
    assert client.delete(f"/routes/{route.id}", headers=as_user(OTHER)).status_code == 403
    assert every(db, Route).count() == 1


def test_admin_borra_rutas(client, db, make_spot):
    spot = make_spot()
    route = Route(spot_id=spot.id, name="Sendero")
    db.add(route)
    db.commit()
    assert client.delete(f"/routes/{route.id}", headers=as_user(ADMIN)).status_code == 200


def test_ruta_inexistente(client):
    assert client.delete("/routes/999", headers=as_user(OWNER)).status_code == 404


# -------- Escalada --------

def test_duenio_borra_un_sector_sugerido_por_otro_con_sus_vias(client, db, make_spot):
    spot = make_spot()
    sector_id = client.post("/sectors/", json={"spot_id": spot.id, "name": "Sugerido"}, headers=as_user(OTHER)).json()["id"]
    client.post("/climbingroutes/", json={"sector_id": sector_id, "name": "Vía"}, headers=as_user(OTHER))
    assert client.delete(f"/sectors/{sector_id}", headers=as_user(OWNER)).status_code == 200
    assert every(db, ClimbingSector).count() == 0
    assert every(db, ClimbingRoute).count() == 0
    assert contribution(db, "climbing_sector").status == "withdrawn"


def test_borrar_un_sector_retira_los_aportes_pendientes_de_sus_vias(client, db, make_spot):
    spot = make_spot()
    sector = ClimbingSector(spot_id=spot.id, name="Aprobado")
    db.add(sector)
    db.commit()
    client.post("/climbingroutes/", json={"sector_id": sector.id, "name": "Vía nueva"}, headers=as_user(OTHER))
    client.delete(f"/sectors/{sector.id}", headers=as_user(OWNER))
    assert contribution(db, "climbing_route").status == "withdrawn"


def test_quien_sugirio_un_sector_no_lo_borra_por_aca(client, make_spot):
    # Lo retira desde /profile (withdraw): el borrado es del dueño del lugar.
    spot = make_spot()
    sector_id = client.post("/sectors/", json={"spot_id": spot.id, "name": "Sugerido"}, headers=as_user(OTHER)).json()["id"]
    assert client.delete(f"/sectors/{sector_id}", headers=as_user(OTHER)).status_code == 403


def test_duenio_borra_una_via(client, db, make_spot):
    spot = make_spot()
    sector = ClimbingSector(spot_id=spot.id, name="Aprobado")
    db.add(sector)
    db.flush()
    route = ClimbingRoute(sector_id=sector.id, name="Vía")
    db.add(route)
    db.commit()
    assert client.delete(f"/climbingroutes/{route.id}", headers=as_user(OWNER)).status_code == 200
    assert every(db, ClimbingRoute).count() == 0
    assert client.delete("/climbingroutes/999", headers=as_user(OWNER)).status_code == 404


# -------- Dashboard --------

def test_owner_content_trae_todo_con_lo_pendiente(client, db, make_spot):
    spot = make_spot()
    sector = ClimbingSector(spot_id=spot.id, name="Aprobado")
    db.add_all([sector, Route(spot_id=spot.id, name="Sendero")])
    db.commit()
    client.post("/climbingroutes/", json={"sector_id": sector.id, "name": "Vía nueva"}, headers=as_user(OTHER))
    body = client.get(f"/spots/{spot.id}/owner-content", headers=as_user(OWNER)).json()
    assert [r["name"] for r in body["routes"]] == ["Sendero"]
    [s] = body["sectors"]
    assert [(r["name"], r["is_approved"]) for r in s["routes"]] == [("Vía nueva", False)]
    assert "surf_schools" not in body and "kayaks" not in body


# -------- Lugares: "Eliminar todos" de Lugares nuevos --------

def test_admin_borra_varios_lugares_nuevos_pero_no_los_publicados(client, db, make_spot):
    from models import SpotDB
    nuevo1 = make_spot(name="Nuevo Uno", approved=False, photos=1).id
    nuevo2 = make_spot(name="Nuevo Dos", approved=False).id
    publicado = make_spot(name="Publicado", approved=True).id
    r = client.post("/admin/spots/delete-many", json={"ids": [nuevo1, nuevo2, publicado]}, headers=as_user(ADMIN))
    assert r.status_code == 200
    assert sorted(r.json()["deleted"]) == sorted([nuevo1, nuevo2])
    assert [s.id for s in every(db, SpotDB)] == [publicado]


def test_solo_el_admin_borra_varios_lugares(client, db, make_spot):
    spot = make_spot(approved=False)
    assert client.post("/admin/spots/delete-many", json={"ids": [spot.id]}, headers=as_user(OWNER)).status_code == 403
