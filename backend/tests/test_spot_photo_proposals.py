"""Fotos de un lugar sin dueño (item_photos.propose_spot_photos): las propone
cualquier usuario logueado, de a una persona por vez, y pasan por revisión,
hasta completar las 10 del lugar. A uno con dueño no: las suma él.

Y un lugar que no cargó el admin tiene fotos sí o sí: no se publica sin
ninguna y el dueño no borra la última."""
import pytest

from conftest import ADMIN, OTHER, OWNER, as_user, every, new_photo_id
from models import Contribution, ItemPhoto, SpotImage

THIRD = "third@test.com"


@pytest.fixture
def unowned(make_spot):
    """Como los que carga o importa el admin."""
    def _make(**fields):
        return make_spot(**{"name": "Laguna", "slug": "laguna", "owner": ADMIN, **fields})
    return _make


def propose(client, spot_id, ns, user=OTHER):
    ids = [new_photo_id(spot_id, n) for n in ns]
    return client.post("/photos", json={"target": "spot", "target_id": spot_id, "public_ids": ids}, headers=as_user(user))


def can_upload(client, spot_id, n, user=OTHER):
    return client.get(f"/spots/{spot_id}/can-upload", params={"public_id": f"{spot_id}/{n:016x}"}, headers=as_user(user))


def viewer(client, spot_id, user=None):
    return client.get(f"/spots/{spot_id}/viewer", headers=as_user(user) if user else {}).json()


def test_proponer_queda_en_revision_y_no_se_ve(client, db, unowned):
    spot = unowned(photos=3)
    assert client.get("/spots/by-slug/laguna").json()["open_to_photos"] is True
    assert can_upload(client, spot.id, 1).status_code == 200
    r = propose(client, spot.id, [1, 2])
    assert r.status_code == 200, r.text
    assert r.json()["pending"] is True
    assert len(client.get("/spots/by-slug/laguna").json()["images"]) == 3
    titles = [c.title for c in db.query(Contribution).filter_by(kind="photo")]
    assert titles == ["Foto de «Laguna»", "Foto de «Laguna»"]
    # 10 menos las 3 publicadas y las 2 en revisión.
    assert viewer(client, spot.id, OTHER)["photo_slots"] == 5
    assert viewer(client, spot.id, OTHER)["photo_proposal"] == "mine"
    assert viewer(client, spot.id, THIRD)["photo_proposal"] == "other"
    assert viewer(client, spot.id)["photo_proposal"] == "other"


def test_solo_una_persona_a_la_vez_y_hasta_10_contando_las_en_revision(client, unowned):
    spot = unowned(photos=6)
    assert propose(client, spot.id, [1]).status_code == 200
    # La misma persona puede sumar más, hasta llegar a 10.
    r = propose(client, spot.id, [2, 3, 4, 5])
    assert r.status_code == 409 and "Entran 3 fotos más" in r.text
    assert propose(client, spot.id, [2, 3, 4]).status_code == 200
    r = propose(client, spot.id, [5])
    assert r.status_code == 409 and "máximo de 10" in r.text
    assert viewer(client, spot.id, OTHER)["photo_slots"] == 0


def test_otra_persona_espera_a_que_se_revisen(client, unowned):
    spot = unowned()
    assert propose(client, spot.id, [1]).status_code == 200
    r = propose(client, spot.id, [7], user=THIRD)
    assert r.status_code == 409 and "Otra persona" in r.text
    # Ni siquiera sube el archivo.
    assert can_upload(client, spot.id, 7, user=THIRD).status_code == 409


def test_aprobar_las_pasa_a_la_galeria(client, db, unowned):
    spot = unowned()
    propose(client, spot.id, [1, 2])
    pending = client.get("/admin/contributions", headers=as_user(ADMIN)).json()
    assert pending[0]["item"] == {"cloudinary_public_id": new_photo_id(spot.id, 1), "target_name": "Laguna"}
    for c in pending:
        assert client.post(f"/admin/contributions/{c['id']}/approve", headers=as_user(ADMIN)).status_code == 200
    images = client.get("/spots/by-slug/laguna").json()["images"]
    assert [i["cloudinary_public_id"] for i in images] == [new_photo_id(spot.id, 1), new_photo_id(spot.id, 2)]
    assert [i["is_main"] for i in images] == [True, False]
    assert every(db, ItemPhoto).count() == 0
    # Revisadas: otra persona ya puede mandar.
    seen = viewer(client, spot.id, THIRD)
    assert (seen["photo_proposal"], seen["photo_slots"]) == (None, 8)
    assert propose(client, spot.id, [3], user=THIRD).status_code == 200


def test_rechazar_borra_y_el_lugar_queda_abierto(client, db, unowned, destroyed):
    spot = unowned()
    propose(client, spot.id, [1])
    contribution = db.query(Contribution).filter_by(kind="photo").one()
    client.post(f"/admin/contributions/{contribution.id}/reject", json={"reason": "Es de otro lugar"}, headers=as_user(ADMIN))
    assert destroyed == [new_photo_id(spot.id, 1)]
    assert viewer(client, spot.id, THIRD)["photo_proposal"] is None
    assert propose(client, spot.id, [2], user=THIRD).status_code == 200


def test_retirarlas_tambien_deja_el_lugar_abierto(client, db, unowned):
    spot = unowned()
    propose(client, spot.id, [1])
    contribution = db.query(Contribution).filter_by(kind="photo").one()
    assert client.post(f"/contributions/{contribution.id}/withdraw", headers=as_user(OTHER)).status_code == 200
    assert propose(client, spot.id, [2], user=THIRD).status_code == 200


def test_a_un_lugar_con_duenio_no(client, make_spot):
    owned = make_spot(name="Camping de Owner", slug="camping-de-owner", photos=2)
    assert client.get("/spots/by-slug/camping-de-owner").json()["open_to_photos"] is False
    r = propose(client, owned.id, [1])
    assert r.status_code == 409 and "tiene dueño" in r.text
    assert can_upload(client, owned.id, 1).status_code == 409
    assert viewer(client, owned.id, OTHER)["photo_slots"] == 0
    # Ni siquiera el dueño por acá: las suma desde su panel (pedido de cambio).
    r = propose(client, owned.id, [1], user=OWNER)
    assert r.status_code == 409 and "Administrar" in r.text


def test_playas_y_sugeridos_aprobados_no_tienen_duenio(client, make_spot):
    beach = make_spot(name="Playa", slug="playa", category="Surf", photos=1)
    suggested = make_spot(name="Sugerido", slug="sugerido", photos=1, suggested_by_visitor=True)
    assert propose(client, beach.id, [1]).status_code == 200
    assert propose(client, suggested.id, [1]).status_code == 200


def test_quien_no_puede(client, unowned, make_spot):
    hidden = unowned(name="Sin publicar", slug="sin-publicar", approved=False)
    assert propose(client, hidden.id, [1]).status_code == 404
    assert can_upload(client, hidden.id, 1).status_code == 403
    spot = unowned()
    ids = [new_photo_id(spot.id, 1)]
    assert client.post("/photos", json={"target": "spot", "target_id": spot.id, "public_ids": ids}).status_code == 401
    # Una foto de otro lugar no.
    other = unowned(name="Otro", slug="otro")
    r = client.post("/photos", json={"target": "spot", "target_id": spot.id, "public_ids": [new_photo_id(other.id, 2)]},
                    headers=as_user(OTHER))
    assert r.status_code == 400


def test_las_del_admin_van_directo_y_respetan_el_tope(client, db, unowned):
    spot = unowned(photos=9)
    r = propose(client, spot.id, [1], user=ADMIN)
    assert r.json()["pending"] is False
    assert db.query(SpotImage).filter_by(spot_id=spot.id).count() == 10
    assert db.query(Contribution).count() == 0
    assert propose(client, spot.id, [2], user=ADMIN).status_code == 409


def test_si_se_sumaron_fotos_mientras_tanto_se_agregan_al_final_sin_pasar_de_10(client, db, unowned):
    spot = unowned()
    propose(client, spot.id, [1, 2])
    for i in range(9):
        db.add(SpotImage(spot_id=spot.id, cloudinary_public_id=f"del-admin-{i}", is_main=(i == 0), order=i))
    db.commit()
    first, second = db.query(Contribution).filter_by(kind="photo").order_by(Contribution.id).all()
    assert client.post(f"/admin/contributions/{first.id}/approve", headers=as_user(ADMIN)).status_code == 200
    rows = db.query(SpotImage).filter_by(spot_id=spot.id).order_by(SpotImage.order).all()
    assert (rows[-1].cloudinary_public_id, rows[-1].is_main) == (new_photo_id(spot.id, 1), False)
    r = client.post(f"/admin/contributions/{second.id}/approve", headers=as_user(ADMIN))
    assert r.status_code == 400 and "10" in r.text


# -------- Fotos sí o sí --------

def test_no_se_publica_sin_fotos_un_lugar_que_cargo_otro(client, make_spot):
    spot = make_spot(approved=False)
    r = client.patch(f"/admin/spots/{spot.id}/approve", params={"approved": True}, headers=as_user(ADMIN))
    assert r.status_code == 409 and "fotos" in r.text
    with_photo = make_spot(name="Con foto", slug="con-foto", approved=False, photos=1)
    assert client.patch(f"/admin/spots/{with_photo.id}/approve", params={"approved": True}, headers=as_user(ADMIN)).status_code == 200


def test_los_del_admin_se_publican_sin_fotos(client, unowned):
    spot = unowned(approved=False)
    assert client.patch(f"/admin/spots/{spot.id}/approve", params={"approved": True}, headers=as_user(ADMIN)).status_code == 200


def test_el_duenio_no_borra_la_ultima_foto(client, make_spot):
    spot = make_spot(photos=2)
    first, last = f"viejas/{spot.id}/0", f"viejas/{spot.id}/1"
    assert client.delete(f"/admin/images/{first}", headers=as_user(OWNER)).status_code == 200
    r = client.delete(f"/admin/images/{last}", headers=as_user(OWNER))
    assert r.status_code == 409 and "al menos una foto" in r.text
    # El admin sí.
    assert client.delete(f"/admin/images/{last}", headers=as_user(ADMIN)).status_code == 200
