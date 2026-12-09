"""Orígenes que pueden llamar a la API desde el navegador."""


def preflight(client, origin):
    return client.options("/spots/ids", headers={"Origin": origin, "Access-Control-Request-Method": "GET"})


def test_el_sitio_puede_llamar_a_la_api(client):
    for origin in ("https://rumboapp.uy", "https://www.rumboapp.uy"):
        assert preflight(client, origin).headers.get("access-control-allow-origin") == origin


def test_otra_app_no(client):
    """rumbo-eight.vercel.app es otra app: estaba en la lista por error."""
    assert "access-control-allow-origin" not in preflight(client, "https://rumbo-eight.vercel.app").headers


def test_la_compu_puede_llamar_fuera_de_produccion(client):
    assert preflight(client, "http://localhost:3000").headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_en_produccion_sin_localhost_ni_documentacion(tmp_path):
    """En Railway: localhost fuera de CORS y sin /docs (en un proceso aparte,
    porque main lee las variables al importarse)."""
    import subprocess
    import sys
    from pathlib import Path
    script = (
        "import main\n"
        "print(main.app.docs_url, main.app.openapi_url, 'http://localhost:3000' in main.origins)\n"
    )
    env = {**__import__('os').environ, "RAILWAY_ENVIRONMENT_NAME": "production", "UPLOAD_CLEANUP": "off",
           "DATABASE_URL": f"sqlite:///{tmp_path / 'x.db'}"}
    out = subprocess.run([sys.executable, "-c", script], cwd=Path(__file__).parent.parent, env=env, capture_output=True, text=True, timeout=60)
    assert out.stdout.strip().splitlines()[-1] == "None None False", out.stderr[-500:]
    env["API_DOCS"] = "on"
    out = subprocess.run([sys.executable, "-c", script], cwd=Path(__file__).parent.parent, env=env, capture_output=True, text=True, timeout=60)
    assert out.stdout.strip().splitlines()[-1].startswith("/docs /openapi.json"), out.stderr[-500:]


def test_un_content_length_raro_da_400(client):
    res = client.post("/reports", content=b"{}", headers={"Content-Length": "abc", "Content-Type": "application/json"})
    assert res.status_code == 400
