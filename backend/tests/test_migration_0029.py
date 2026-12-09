"""La migración 0029 crea blog_post_spots y la llena con los lugares que
nombran las notas que ya existen (en el mapa o en una tarjeta)."""
import json
import os
import tempfile

from alembic import command
from sqlalchemy import create_engine, inspect, text

from conftest import DB_URL, alembic_config


def test_llena_los_lugares_de_las_notas_existentes():
    url = f"sqlite:///{os.path.join(tempfile.mkdtemp(), 'mig.db')}"
    config = alembic_config(url)
    try:
        command.upgrade(config, "0028")
        engine = create_engine(url)
        blocks = [{"type": "spot", "spot_id": 7}, {"type": "text", "text": "hola"}]
        map_ = {"points": [{"id": "a", "spot_id": 3}, {"id": "b", "name": "Libre", "lat": -34, "lng": -55}, {"id": "c", "spot_id": 7}], "tracks": []}
        with engine.begin() as conn:
            conn.execute(text(
                "INSERT INTO blog_posts (id, slug, title, category, status, featured, map, blocks) "
                "VALUES (1, 'uno', 'Uno', 'rutas', 'published', 0, :map, :blocks), "
                "(2, 'dos', 'Dos', 'consejos', 'draft', 0, NULL, :plain)"
            ), {"map": json.dumps(map_), "blocks": json.dumps(blocks), "plain": json.dumps([{"type": "text", "text": "x"}])})

        command.upgrade(config, "0029")
        with engine.connect() as conn:
            rows = conn.execute(text("SELECT post_id, spot_id FROM blog_post_spots ORDER BY spot_id")).all()
        assert [tuple(r) for r in rows] == [(1, 3), (1, 7)]

        command.downgrade(config, "0028")
        assert "blog_post_spots" not in inspect(engine).get_table_names()
        engine.dispose()
    finally:
        os.environ["DATABASE_URL"] = DB_URL
