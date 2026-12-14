"""Reportar un problema de la página (routers/bug_reports.py): con o sin
cuenta; el admin lo ve y lo resuelve, y quien avisó se entera."""
from conftest import ADMIN, OTHER, as_user
from models import BugReport, Notification, User


def report(client, user=None, **body):
    body = {"description": "El botón de filtros no abre nada", "page": "/search?activity=Trekking",
            "user_agent": "Mozilla/5.0 (Android)", **body}
    return client.post("/bug-reports", json=body, headers=as_user(user) if user else {})


def admin_list(client):
    return client.get("/admin/bug-reports", headers=as_user(ADMIN)).json()


def test_se_reporta_sin_cuenta_y_le_llega_al_admin(client, db):
    assert report(client).status_code == 201
    saved = db.query(BugReport).one()
    assert (saved.page, saved.user_agent, saved.reporter_email, saved.status) == (
        "/search?activity=Trekking", "Mozilla/5.0 (Android)", None, "open")
    aviso = db.query(Notification).filter_by(user_email=ADMIN).one()
    assert aviso.title == "Problema reportado en /search?activity=Trekking"
    assert aviso.link == "/admin?tab=problemas"


def test_con_cuenta_queda_quien_aviso_y_se_entera_al_resolverlo(client, db):
    report(client, user=OTHER)
    [open_] = admin_list(client)["open"]
    assert open_["reporter_email"] == OTHER
    r = client.post(f"/admin/bug-reports/{open_['id']}/resolve", json={"resolution": "Ya abre bien."}, headers=as_user(ADMIN))
    assert r.status_code == 200 and r.json()["status"] == "resolved"
    listed = admin_list(client)
    assert listed["open"] == [] and [x["resolution"] for x in listed["resolved"]] == ["Ya abre bien."]
    aviso = db.query(Notification).filter_by(user_email=OTHER).one()
    assert (aviso.kind, aviso.body, aviso.link) == ("bug_report_resolved", "Ya abre bien.", "/search?activity=Trekking")
    # Dos veces no.
    assert client.post(f"/admin/bug-reports/{open_['id']}/resolve", json={}, headers=as_user(ADMIN)).status_code == 409
    # Si vuelve a pasar, se reabre.
    assert client.post(f"/admin/bug-reports/{open_['id']}/reopen", headers=as_user(ADMIN)).json()["status"] == "open"


def test_lo_que_no_se_acepta(client):
    assert report(client, description="   no anda  ").status_code == 422
    assert report(client, description="x" * 2001).status_code == 422
    assert report(client, user_agent="x" * 301).status_code == 422


def test_la_pagina_es_solo_una_ruta_del_sitio(client, db):
    for page in ["https://otro.com/phishing", "//otro.com", "javascript:alert(1)"]:
        report(client, page=page)
    assert [r.page for r in db.query(BugReport)] == [None, None, None]


def test_solo_el_admin_los_ve_y_resuelve(client, db):
    report(client)
    report_id = db.query(BugReport).one().id
    assert client.get("/admin/bug-reports", headers=as_user(OTHER)).status_code == 403
    assert client.get("/admin/bug-reports").status_code == 401
    assert client.post(f"/admin/bug-reports/{report_id}/resolve", json={}, headers=as_user(OTHER)).status_code == 403
    assert client.post("/admin/bug-reports/999/resolve", json={}, headers=as_user(ADMIN)).status_code == 404


def test_al_borrar_la_cuenta_el_reporte_queda_sin_su_email(client, db):
    db.add(User(id=OTHER, email=OTHER))
    db.commit()
    report(client, user=OTHER)
    assert client.delete("/users/me", headers=as_user(OTHER)).status_code == 200
    db.expire_all()
    assert db.query(BugReport).one().reporter_email is None
