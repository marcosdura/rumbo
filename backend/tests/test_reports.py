"""Reportes: reportar spots y reseñas; la cola del admin y sus
acciones (reports.py)."""
import pytest

from conftest import ADMIN, OTHER, OWNER, as_user
from models import Report, Review, SpotDB

REPORTER = "reporta@test.com"


def report(client, kind, target_id, reason="false_info", comment=None, user=REPORTER):
    body = {"target_kind": kind, "target_id": target_id, "reason": reason}
    if comment is not None:
        body["comment"] = comment
    return client.post("/reports", json=body, headers=as_user(user))


def resolve(client, kind, target_id, action, reason=None, user=ADMIN):
    body = {"target_kind": kind, "target_id": target_id, "action": action}
    if reason is not None:
        body["reason"] = reason
    return client.post("/admin/reports/resolve", json=body, headers=as_user(user))


def queue(client):
    return client.get("/admin/reports", headers=as_user(ADMIN)).json()


@pytest.fixture
def review(db, make_spot, make_user):
    spot = make_spot()
    author = make_user(OTHER)
    r = Review(spot_id=spot.id, user_id=author.id, rating=1, comment="Texto ofensivo")
    db.add(r)
    db.commit()
    return r


# -------- Reportar --------

def test_reportar_un_spot(client, db, make_spot):
    spot = make_spot()
    assert report(client, "spot", spot.id).status_code == 201
    r = db.query(Report).one()
    assert (r.target_kind, r.spot_id, r.reporter_email, r.status) == ("spot", spot.id, REPORTER, "open")


def test_hace_falta_sesion(client, make_spot):
    spot = make_spot()
    r = client.post("/reports", json={"target_kind": "spot", "target_id": spot.id, "reason": "spam"})
    assert r.status_code == 401


def test_un_reporte_abierto_por_persona(client, make_spot):
    spot = make_spot()
    report(client, "spot", spot.id)
    assert report(client, "spot", spot.id, "spam").status_code == 409
    assert report(client, "spot", spot.id, user="otra@test.com").status_code == 201


def test_no_se_reporta_lo_propio(client, make_spot):
    spot = make_spot()
    assert report(client, "spot", spot.id, user=OWNER).status_code == 400


def test_otro_exige_comentario(client, make_spot):
    spot = make_spot()
    assert report(client, "spot", spot.id, "other").status_code == 422
    assert report(client, "spot", spot.id, "other", "  ").status_code == 422
    assert report(client, "spot", spot.id, "other", "Cobran entrada").status_code == 201


@pytest.mark.parametrize("kind,reason", [("hotel", "spam"), ("spot", "me cae mal")])
def test_tipo_o_motivo_desconocido(client, make_spot, kind, reason):
    spot = make_spot()
    assert report(client, kind, spot.id, reason).status_code == 422


def test_solo_se_reporta_lo_publicado(client, make_spot):
    pending = make_spot(name="Pendiente", approved=False)
    assert report(client, "spot", pending.id).status_code == 404
    assert report(client, "spot", 999).status_code == 404


def test_reportar_una_resenia(client, review):
    assert report(client, "review", review.id, "offensive").status_code == 201


def test_el_autor_no_reporta_su_resenia(client, review):
    assert report(client, "review", review.id, user=OTHER).status_code == 400


@pytest.mark.parametrize("kind", ["surf_school", "kayak", "surf_review", "kayak_review"])
def test_los_tipos_viejos_de_escuela_ya_no_se_reportan(client, kind):
    # Las escuelas y los kayaks son lugares: se reportan como "spot".
    assert report(client, kind, 1).status_code == 422


def test_la_motivos_que_se_ofrecen(client):
    values = [r["value"] for r in client.get("/reports/reasons").json()]
    assert values == ["suggest_change", "false_info", "offensive", "spam", "wrong_photos", "closed", "other"]


# -------- Cola del admin --------

def test_la_cola_agrupa_por_cosa_reportada(client, make_spot, review):
    spot = make_spot(name="Otro lugar")
    report(client, "review", review.id, "offensive")
    report(client, "review", review.id, "spam", user="b@test.com")
    report(client, "spot", spot.id)
    groups = queue(client)
    assert [(g["target_kind"], g["count"]) for g in groups] == [("review", 2), ("spot", 1)]
    first = groups[0]
    assert first["reasons"] == {"offensive": 1, "spam": 1}
    assert first["target"]["comment"] == "Texto ofensivo"
    assert first["actions"] == ["delete", "dismiss"]


def test_la_cola_solo_para_admin(client):
    assert client.get("/admin/reports", headers=as_user(REPORTER)).status_code == 403


def test_descartar_cierra_todos_los_reportes(client, db, make_spot):
    spot = make_spot()
    report(client, "spot", spot.id)
    report(client, "spot", spot.id, user="b@test.com")
    assert resolve(client, "spot", spot.id, "dismiss").status_code == 200
    assert {r.status for r in db.query(Report)} == {"dismissed"}
    assert queue(client) == []
    db.expire_all()
    assert db.get(SpotDB, spot.id).is_approved is True, "descartar no toca el spot"


def test_despublicar_un_spot_con_motivo(client, db, make_spot):
    spot = make_spot()
    report(client, "spot", spot.id, "closed")
    assert resolve(client, "spot", spot.id, "unpublish").status_code == 422, "el motivo es obligatorio"
    assert resolve(client, "spot", spot.id, "unpublish", "Nos confirmaron que cerró").status_code == 200
    db.expire_all()
    s = db.get(SpotDB, spot.id)
    assert (s.is_approved, s.rejection_reason) == (False, "Nos confirmaron que cerró")
    assert db.query(Report).one().resolution == "unpublished"


def test_borrar_una_resenia_reportada(client, db, review):
    report(client, "review", review.id, "offensive")
    assert resolve(client, "review", review.id, "delete").status_code == 200
    assert db.query(Review).count() == 0
    assert db.query(Report).one().resolution == "deleted"


def test_accion_que_no_aplica(client, make_spot):
    spot = make_spot()
    report(client, "spot", spot.id)
    # Un spot no se borra desde un reporte (eso es Eliminar, para el spam).
    assert resolve(client, "spot", spot.id, "delete").status_code == 422


def test_resolver_sin_reportes_abiertos(client, make_spot):
    spot = make_spot()
    assert resolve(client, "spot", spot.id, "dismiss").status_code == 404


def test_si_lo_reportado_ya_no_existe_se_cierra_igual(client, db, review):
    report(client, "review", review.id, "offensive")
    db.delete(db.get(Review, review.id))
    db.commit()
    assert queue(client)[0]["target"] == {"exists": False}
    assert resolve(client, "review", review.id, "delete").status_code == 200
    assert db.query(Report).one().status == "dismissed"


def test_solo_el_admin_resuelve(client, make_spot):
    spot = make_spot()
    report(client, "spot", spot.id)
    assert resolve(client, "spot", spot.id, "dismiss", user=REPORTER).status_code == 403


# -------- El admin borra cualquier reseña --------

def test_el_admin_borra_una_resenia_ajena(client, db, review):
    report(client, "review", review.id, "offensive")
    assert resolve(client, "review", review.id, "delete").status_code == 200
    assert db.query(Review).count() == 0
    assert db.query(Report).one().status == "actioned"


def test_el_borrado_de_reseñas_va_solo_por_reportes(client, review):
    # El segundo camino (DELETE /admin/reviews) no lo usaba la interfaz y no
    # borraba la foto de la reseña: ya no existe.
    assert client.delete(f"/admin/reviews/review/{review.id}", headers=as_user(ADMIN)).status_code in (404, 405)


# -------- Errores en un lugar: le llegan a su dueño, que los corrige --------

def error_reports(client, spot_id, user=OWNER):
    return client.get(f"/spots/{spot_id}/error-reports", headers=as_user(user))


def fixed(client, spot_id, report_id, user=OWNER):
    return client.post(f"/spots/{spot_id}/error-reports/{report_id}/fixed", headers=as_user(user))


def test_el_duenio_recibe_el_aviso_y_lo_ve_en_su_panel_sin_quien_lo_mando(client, db, make_spot):
    from models import Notification
    spot = make_spot()
    report(client, "spot", spot.id, reason="closed", comment="Cerró en 2025")
    aviso = db.query(Notification).filter_by(user_email=OWNER).one()
    assert (aviso.kind, aviso.title, aviso.body, aviso.link) == (
        "spot_error_reported", f"Avisaron un error en {spot.name}",
        "El lugar ya no existe o cerró: «Cerró en 2025»", f"/dashboard/spots/{spot.id}")
    [seen] = error_reports(client, spot.id).json()
    assert seen["reason_label"] == "El lugar ya no existe o cerró" and seen["comment"] == "Cerró en 2025"
    assert "reporter_email" not in seen


def test_spam_u_ofensivo_solo_al_admin(client, db, make_spot):
    from models import Notification
    spot = make_spot()
    report(client, "spot", spot.id, reason="spam")
    assert db.query(Notification).filter_by(user_email=OWNER).count() == 0
    assert error_reports(client, spot.id).json() == []


def test_un_lugar_sin_duenio_no_le_avisa_a_nadie_mas(client, db, make_spot):
    from models import Notification
    spot = make_spot(owner=ADMIN)
    report(client, "spot", spot.id)
    assert [n.user_email for n in db.query(Notification)] == [ADMIN]


def test_corregido_se_cierra_y_quien_aviso_se_entera(client, db, make_spot):
    from models import Notification
    spot = make_spot()
    report(client, "spot", spot.id)
    report_id = db.query(Report).one().id
    assert fixed(client, spot.id, report_id).status_code == 200
    r = db.query(Report).one()
    db.refresh(r)
    assert (r.status, r.resolution, r.resolved_by) == ("actioned", "fixed", OWNER)
    aviso = db.query(Notification).filter_by(user_email=REPORTER).one()
    assert aviso.title == f"Corrigieron lo que avisaste en {spot.name}"
    assert error_reports(client, spot.id).json() == []
    # Ni en la cola del admin ni dos veces.
    assert queue(client) == []
    assert fixed(client, spot.id, report_id).status_code == 409


def test_solo_su_duenio(client, db, make_spot):
    spot = make_spot()
    other_spot = make_spot(name="Otro", slug="otro", owner=OTHER)
    report(client, "spot", spot.id)
    report_id = db.query(Report).one().id
    assert error_reports(client, spot.id, user=OTHER).status_code == 403
    assert fixed(client, spot.id, report_id, user=OTHER).status_code == 403
    # Por otro lugar suyo tampoco llega al aviso de este.
    assert fixed(client, other_spot.id, report_id, user=OTHER).status_code == 404
    assert fixed(client, spot.id, report_id, user=ADMIN).status_code == 200


# -------- Sugerir un cambio --------

def test_sugerir_un_cambio_le_llega_al_duenio(client, db, make_spot):
    spot = make_spot()
    assert report(client, "spot", spot.id, "suggest_change").status_code == 422  # sin decir cuál
    assert report(client, "spot", spot.id, "suggest_change", "Ahora abre todo el año").status_code == 201
    titles = [n["title"] for n in client.get("/notifications/", headers=as_user(OWNER)).json()["items"]]
    assert f"Sugirieron un cambio en {spot.name}" in titles
    [r] = error_reports(client, spot.id).json()
    assert (r["reason"], r["comment"]) == ("suggest_change", "Ahora abre todo el año")
    assert fixed(client, spot.id, r["id"]).status_code == 200
    titles = [n["title"] for n in client.get("/notifications/", headers=as_user(REPORTER)).json()["items"]]
    assert f"Hicieron el cambio que sugeriste en {spot.name}" in titles


def test_sobre_una_resenia_no_se_sugieren_cambios(client, review):
    assert report(client, "review", review.id, "suggest_change", "x").status_code == 422


# -------- Falta un dato / Un dato está mal: elegidos de una lista --------

DUCHA = {"key": "amenity:Ducha", "group": "Camping", "label": "Ducha"}
PRECIO = {"key": "price", "group": "General", "label": "Precio", "current": "$500 / noche", "value": "$700"}


def report_info(client, spot_id, reason, items=(), comment=None, user=REPORTER, kind="spot"):
    return client.post("/reports", headers=as_user(user), json={
        "target_kind": kind, "target_id": spot_id, "reason": reason, "items": list(items), "comment": comment})


def test_los_datos_marcados_le_llegan_al_admin_y_al_duenio(client, db, make_spot):
    from models import Notification
    spot = make_spot()
    assert report_info(client, spot.id, "missing_info", [DUCHA], "Hay canoas").status_code == 201
    assert report_info(client, spot.id, "wrong_info", [PRECIO, DUCHA]).status_code == 201, "son dos cosas distintas"
    [group] = queue(client)
    assert [[i["label"] for i in r["items"]] for r in group["reports"]] == [["Ducha"], ["Precio", "Ducha"]]
    assert [r["reason_label"] for r in error_reports(client, spot.id).json()] == ["Falta un dato", "Un dato está mal"]
    avisos = [(n.title, n.body) for n in db.query(Notification).filter_by(user_email=OWNER).order_by(Notification.id)]
    assert avisos == [
        (f"Avisaron que falta un dato en {spot.name}", "Ducha · «Hay canoas»"),
        (f"Avisaron que un dato está mal en {spot.name}", "Precio: figura «$500 / noche», sería «$700», Ducha (no hay)"),
    ]


def test_un_aviso_abierto_de_datos_de_cada_tipo(client, make_spot):
    spot = make_spot()
    assert report(client, "spot", spot.id, "closed").status_code == 201
    assert report_info(client, spot.id, "missing_info", [DUCHA]).status_code == 201
    assert report_info(client, spot.id, "missing_info", [DUCHA]).status_code == 409
    assert report(client, "spot", spot.id, "spam").status_code == 409


def test_hay_que_marcar_o_escribir_algo(client, make_spot, review):
    spot = make_spot(name="Otro lugar")
    assert report_info(client, spot.id, "missing_info").status_code == 422
    assert report_info(client, spot.id, "missing_info", comment="Hay canoas").status_code == 201
    assert report_info(client, review.id, "wrong_info", [DUCHA], kind="review").status_code == 422


def test_los_datos_solo_van_en_los_avisos_de_datos(client, db, make_spot):
    spot = make_spot()
    assert report_info(client, spot.id, "closed", [DUCHA]).status_code == 201
    assert db.query(Report).one().items is None


def test_la_descripcion_y_la_ubicacion_no_se_repiten_en_el_aviso():
    from reports import item_text
    item = {"label": "Ubicación en el mapa", "current": "ver la página", "value": None}
    assert item_text("wrong_info", item) == "Ubicación en el mapa: está mal"
