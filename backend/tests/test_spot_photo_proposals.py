"""Las primeras fotos de un lugar que no tiene (item_photos.propose_spot_photos):
las propone cualquier usuario logueado, de a una persona por vez, y pasan
por revisión. Aprobadas, van a la galería del lugar."""
from conftest import ADMIN, OTHER, OWNER, as_user, every, new_photo_id
from models import Contribution, ItemPhoto, SpotImage

THIRD = "third@test.com"


def propose(client, spot_id, ns, user=OTHER):
    ids = [new_photo_id(spot_id, n) for n in ns]
    return client.post("/photos", json={"target": "spot", "target_id": spot_id, "public_ids": ids}, headers=as_user(user))


def can_upload(client, spot_id, n, user=OTHER):
    return client.get(f"/spots/{spot_id}/can-upload", params={"public_id": f"{spot_id}/{n:016x}"}, headers=as_user(user))


def viewer(client, spot_id, user=None):
    return client.get(f"/spots/{spot_id}/viewer", headers=as_user(user) if user else {}).json()


def test_proponer_queda_en_revision_y_no_se_ve(client, db, make_spot):
    spot = make_spot(name="Laguna", slug="laguna")
    assert can_upload(client, spot.id, 1).status_code == 200
    r = propose(client, spot.id, [1, 2])
    assert r.status_code == 200, r.text
    assert r.json()["pending"] is True
    assert client.get("/spots/by-slug/laguna").json()["images"] == []
    titles = [c.title for c in db.query(Contribution).filter_by(kind="photo")]
    assert titles == ["Foto de «Laguna»", "Foto de «Laguna»"]
    assert viewer(client, spot.id, OTHER)["photo_proposal"] == "mine"
    assert viewer(client, spot.id, THIRD)["photo_proposal"] == "other"
    assert viewer(client, spot.id)["photo_proposal"] == "other"


def test_solo_una_persona_a_la_vez(client, make_spot):
    spot = make_spot()
    assert propose(client, spot.id, [1]).status_code == 200
    # La misma persona puede sumar más, hasta 5.
    assert propose(client, spot.id, [2, 3, 4, 5]).status_code == 200
    r = propose(client, spot.id, [6])
    assert r.status_code == 409 and "5 fotos" in r.text
    # Otra persona no, ni siquiera subir el archivo.
    r = propose(client, spot.id, [7], user=THIRD)
    assert r.status_code == 409 and "Otra persona" in r.text
    assert can_upload(client, spot.id, 7, user=THIRD).status_code == 409


def test_aprobar_las_pasa_a_la_galeria(client, db, make_spot):
    spot = make_spot(name="Laguna", slug="laguna")
    propose(client, spot.id, [1, 2])
    pending = client.get("/admin/contributions", headers=as_user(ADMIN)).json()
    assert pending[0]["item"] == {"cloudinary_public_id": new_photo_id(spot.id, 1), "target_name": "Laguna"}
    for c in pending:
        assert client.post(f"/admin/contributions/{c['id']}/approve", headers=as_user(ADMIN)).status_code == 200
    images = client.get("/spots/by-slug/laguna").json()["images"]
    assert [i["cloudinary_public_id"] for i in images] == [new_photo_id(spot.id, 1), new_photo_id(spot.id, 2)]
    assert [i["is_main"] for i in images] == [True, False]
    assert every(db, ItemPhoto).count() == 0
    # Ya tiene fotos: nadie más propone.
    assert viewer(client, spot.id, THIRD)["photo_proposal"] is None
    assert propose(client, spot.id, [3], user=THIRD).status_code == 409


def test_rechazar_borra_y_el_lugar_queda_abierto(client, db, make_spot, destroyed):
    spot = make_spot()
    propose(client, spot.id, [1])
    contribution = db.query(Contribution).filter_by(kind="photo").one()
    client.post(f"/admin/contributions/{contribution.id}/reject", json={"reason": "Es de otro lugar"}, headers=as_user(ADMIN))
    assert destroyed == [new_photo_id(spot.id, 1)]
    assert viewer(client, spot.id, THIRD)["photo_proposal"] is None
    assert propose(client, spot.id, [2], user=THIRD).status_code == 200


def test_retirarlas_tambien_deja_el_lugar_abierto(client, db, make_spot):
    spot = make_spot()
    propose(client, spot.id, [1])
    contribution = db.query(Contribution).filter_by(kind="photo").one()
    assert client.post(f"/contributions/{contribution.id}/withdraw", headers=as_user(OTHER)).status_code == 200
    assert propose(client, spot.id, [2], user=THIRD).status_code == 200


def test_quien_no_puede(client, make_spot):
    with_photos = make_spot(name="Con fotos", slug="con-fotos", photos=1)
    hidden = make_spot(name="Sin publicar", slug="sin-publicar", approved=False)
    mine = make_spot(name="Mío", slug="mio")
    assert propose(client, with_photos.id, [1]).status_code == 409
    assert propose(client, hidden.id, [1]).status_code == 404
    assert can_upload(client, hidden.id, 1).status_code == 403
    # El dueño las suma desde su panel (pedido de cambio).
    r = propose(client, mine.id, [1], user=OWNER)
    assert r.status_code == 409 and "Administrar" in r.text
    # Sin sesión, nada.
    ids = [new_photo_id(mine.id, 1)]
    assert client.post("/photos", json={"target": "spot", "target_id": mine.id, "public_ids": ids}).status_code == 401
    # Una foto de otro lugar no.
    assert propose(client, mine.id, [1], user=OTHER).status_code == 200
    r = client.post("/photos", json={"target": "spot", "target_id": with_photos.id, "public_ids": [new_photo_id(mine.id, 2)]},
                    headers=as_user(OTHER))
    assert r.status_code == 409


def test_las_del_admin_van_directo(client, db, make_spot):
    spot = make_spot(name="Laguna", slug="laguna")
    r = propose(client, spot.id, [1], user=ADMIN)
    assert r.json()["pending"] is False
    assert [i.cloudinary_public_id for i in db.query(SpotImage)] == [new_photo_id(spot.id, 1)]
    assert db.query(Contribution).count() == 0


def test_si_el_duenio_sumo_fotos_mientras_tanto_se_agregan_al_final(client, db, make_spot):
    spot = make_spot()
    propose(client, spot.id, [1])
    db.add(SpotImage(spot_id=spot.id, cloudinary_public_id="del-duenio", is_main=True, order=0))
    db.commit()
    contribution = db.query(Contribution).filter_by(kind="photo").one()
    assert client.post(f"/admin/contributions/{contribution.id}/approve", headers=as_user(ADMIN)).status_code == 200
    rows = db.query(SpotImage).order_by(SpotImage.order).all()
    assert [(i.cloudinary_public_id, i.is_main) for i in rows] == [("del-duenio", True), (new_photo_id(spot.id, 1), False)]
