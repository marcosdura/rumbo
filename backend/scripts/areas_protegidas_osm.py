"""Arma frontend/public/areas-protegidas.json (la capa «Áreas protegidas» del
mapa del buscador).

    py scripts/areas_protegidas_osm.py            # pide a OpenStreetMap y escribe
    py scripts/areas_protegidas_osm.py raw.json   # si existe, desde ahí; si
                                                  # no, pide y la guarda ahí

- La lista, las categorías y las hectáreas son las oficiales: tabla de
  superficies del SNAP del Ministerio de Ambiente, 19/03/2026. Cuando entre un
  área nueva, se agrega a AREAS.
- Los límites son de OpenStreetMap (© colaboradores, ODbL), simplificados: son
  orientativos, no sirven como límite legal. Si el contorno no da una
  superficie parecida a la oficial, el script falla en vez de publicar un
  contorno equivocado.
- Las que OpenStreetMap no tiene (o tiene solo una parte) llevan un punto
  aproximado y se muestran sin contorno."""
import json
import math
import sys
import time
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "frontend" / "public" / "areas-protegidas.json"
API = "https://api.openstreetmap.org/api/0.6"
PARQUE, PAISAJE = "Parque nacional", "Paisaje protegido"
HABITAT, RECURSOS = "Área de manejo de hábitats y especies", "Área protegida con recursos manejados"
# Cuánto puede diferir el contorno de las hectáreas oficiales (en las que
# tienen mar, OpenStreetMap queda hasta un 21 % abajo).
AREA_TOLERANCE = 0.25
# Contornos que se sabe que son de antes de una ampliación: contra cuántas
# hectáreas se comparan. Farrapos sumó islas en marzo de 2026 (decreto 56/026).
OUTLINE_HECTARES = {"esteros-de-farrapos": 16424}
# Cuánto se aparta, como mucho, el contorno simplificado (en grados, ~50 m).
TOLERANCE = 0.0005

# slug, nombre, categoría, departamento(s), hectáreas, y el elemento de OSM o
# un punto aproximado.
AREAS = [
    ("cabo-polonio", "Cabo Polonio", PARQUE, "Rocha", 25820, "relation/10760714"),
    ("san-miguel", "San Miguel", PARQUE, "Rocha", 1603, "relation/10761103"),
    ("laguna-negra", "Laguna Negra", PARQUE, "Rocha", 18587, (-34.05, -53.67)),
    ("arequita", "Arequita", PARQUE, "Lavalleja", 560, "relation/19218409"),
    ("esteros-de-farrapos", "Esteros de Farrapos e Islas del Río Uruguay", PARQUE, "Río Negro", 21565, "relation/11031663"),
    ("humedales-e-islas-del-hum", "Humedales e Islas del Hum", PARQUE, "Soriano", 2340, (-33.40, -58.33)),
    ("isla-de-flores", "Isla de Flores", PARQUE, "Río de la Plata", 5749, "relation/17976655"),
    ("isla-de-lobos", "Isla e Islote de Lobos", PARQUE, "Maldonado", 4006, "relation/17976656"),
    ("quebrada-de-los-cuervos", "Quebrada de los Cuervos y Sierras del Yerbal", PAISAJE, "Treinta y Tres", 19192, (-32.925, -54.455)),
    ("valle-del-lunarejo", "Valle del Lunarejo", PAISAJE, "Rivera", 29286, "relation/17976727"),
    ("chamanga", "Localidad Rupestre de Chamangá", PAISAJE, "Flores", 12172, "relation/11042476"),
    ("laguna-de-rocha", "Laguna de Rocha", PAISAJE, "Rocha", 34295, "relation/10761212"),
    ("laguna-de-castillos", "Laguna de Castillos", PAISAJE, "Rocha", 8245, "relation/11031729"),
    ("paso-centurion", "Paso Centurión y Sierra de Ríos", PAISAJE, "Cerro Largo", 25836, "relation/11042560"),
    ("cerro-verde", "Cerro Verde e Islas de la Coronilla", HABITAT, "Rocha", 8968, "way/153209237"),
    ("laguna-garzon", "Laguna Garzón", HABITAT, "Maldonado y Rocha", 36928, "relation/17976657"),
    ("rincon-de-franquia", "Rincón de Franquía", HABITAT, "Artigas", 1229, "relation/17976654"),
    ("esteros-y-algarrobales", "Esteros y Algarrobales del Río Uruguay", HABITAT, "Río Negro", 1613, "relation/11031693"),
    ("islas-del-queguay", "Islas del Queguay", HABITAT, "Paysandú", 8327, (-32.15, -58.11)),
    ("montes-del-queguay", "Montes del Queguay", RECURSOS, "Paysandú", 19969, "relation/11042511"),
    ("humedales-de-santa-lucia", "Humedales de Santa Lucía", RECURSOS, "Canelones, Montevideo y San José", 86517, "relation/10740573"),
    ("grutas-del-palacio", "Grutas del Palacio", "Monumento natural", "Flores", 17, "relation/17976653"),
    # Se llama parque nacional pero no está en el SNAP.
    ("santa-teresa", "Santa Teresa", "Parque nacional fuera del SNAP", "Rocha", None, "relation/3470427"),
]


# Lo que dice el globo del mapa: una línea por área, de las páginas del
# Ministerio de Ambiente (gub.uy y ambiente.gub.uy/oan/snap, diciembre 2026).
SUMMARIES = {
    "cabo-polonio": "Dunas, lobos marinos y un pueblo sin autos. Se entra en los vehículos habilitados, desde la Puerta del Polonio (Ruta 10).",
    "san-miguel": "Sierras, bañados y el Fuerte de San Miguel, a 7 km del Chuy.",
    "laguna-negra": "Laguna y bañados del este de Rocha, parque nacional desde 2025.",
    "arequita": "El cerro volcánico y uno de los montes de ombúes más grandes del país, a 11 km de Minas.",
    "esteros-de-farrapos": "Bañados e islas del río Uruguay, entre Nuevo Berlín y San Javier.",
    "humedales-e-islas-del-hum": "Islas y humedales donde el río Negro y el San Salvador llegan al río Uruguay.",
    "isla-de-flores": "Faro de 1828 y más de 30 especies de aves frente a Montevideo. Se visita solo en salidas autorizadas.",
    "isla-de-lobos": "Lobos y leones marinos a 8 km de Punta del Este. Protege también el mar que la rodea.",
    "quebrada-de-los-cuervos": "Una garganta de más de 100 metros en las sierras de Treinta y Tres.",
    "valle-del-lunarejo": "Quebradas, cascadas y más de 150 especies de aves sobre la Ruta 30.",
    "chamanga": "La mayor concentración de pinturas rupestres del país. Hoy no recibe visitas.",
    "laguna-de-rocha": "Laguna que se abre y se cierra al mar, con más de 220 especies de aves.",
    "laguna-de-castillos": "El monte de ombúes más grande de la costa. Las visitas se coordinan antes.",
    "paso-centurion": "Sierras y monte en la frontera con Brasil, con animales que no se ven en el resto del país.",
    "cerro-verde": "Costa, islas y mar donde se alimentan las tortugas verdes, al lado de Santa Teresa.",
    "laguna-garzon": "Laguna, monte y costa entre Maldonado y Rocha.",
    "rincon-de-franquia": "Monte e islas en el extremo norte del país, en Bella Unión.",
    "esteros-y-algarrobales": "Algarrobales y esteros en un predio privado. Hoy recibe solo a centros educativos, con coordinación.",
    "islas-del-queguay": "Nueve islas en la desembocadura del río Queguay, protegidas desde 2025.",
    "montes-del-queguay": "Uno de los montes de ribera más grandes del país, para remar y caminar. Cerca de Guichón.",
    "humedales-de-santa-lucia": "Humedales, monte y playas a 20 km de Montevideo.",
    "grutas-del-palacio": "Columnas de piedra en una gruta que se recorre con guía, cerca de Trinidad.",
    "santa-teresa": "La fortaleza, playas y monte en la costa de Rocha. Se llama parque nacional, pero no integra el sistema oficial (SNAP).",
}


def fetch() -> dict:
    """Cada contorno, con la geometría en el elemento (como `out geom` de
    Overpass). De la API de OpenStreetMap, por id: son unos 20 pedidos chicos,
    y Overpass suele estar saturado."""
    elements = []
    for *_, source in AREAS:
        if not isinstance(source, str):
            continue
        req = urllib.request.Request(f"{API}/{source}/full.json", headers={"User-Agent": "rumbo-data-import"})
        with urllib.request.urlopen(req, timeout=60) as r:
            body = json.load(r)["elements"]
        nodes = {e["id"]: {"lat": e["lat"], "lon": e["lon"]} for e in body if e["type"] == "node"}
        lines = {e["id"]: [nodes[n] for n in e["nodes"]] for e in body if e["type"] == "way"}
        kind, number = source.split("/")
        el = next(e for e in body if e["type"] == kind and e["id"] == int(number))
        if kind == "way":
            el["geometry"] = lines[el["id"]]
        for m in el.get("members", []):
            if m["type"] == "way":
                m["geometry"] = lines[m["ref"]]
        elements.append(el)
        time.sleep(1)
    return {"elements": elements}


def stitch(lines: list[list[tuple]]) -> list[list[tuple]]:
    """Une los tramos de una relación en anillos cerrados."""
    lines = [list(l) for l in lines if len(l) > 1]
    rings = []
    while lines:
        ring = lines.pop()
        while ring[0] != ring[-1]:
            for i, l in enumerate(lines):
                if l[0] == ring[-1]:
                    ring += l[1:]
                elif l[-1] == ring[-1]:
                    ring += l[::-1][1:]
                else:
                    continue
                lines.pop(i)
                break
            else:
                raise ValueError("contorno sin cerrar")
        rings.append(ring)
    return rings


def hectares(ring: list[tuple]) -> float:
    lat0 = math.radians(sum(p[0] for p in ring) / len(ring))
    xy = [(math.radians(lng) * math.cos(lat0) * 6371000, math.radians(lat) * 6371000) for lat, lng in ring]
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(xy, xy[1:]))) / 2 / 10000


def simplify(points: list[tuple], tolerance: float) -> list[tuple]:
    """Douglas-Peucker."""
    if len(points) < 3:
        return points
    (ay, ax), (by, bx) = points[0], points[-1]
    length = math.hypot(bx - ax, by - ay)

    def off(p):
        if not length:
            return math.hypot(p[1] - ax, p[0] - ay)
        return abs((bx - ax) * (ay - p[0]) - (ax - p[1]) * (by - ay)) / length

    far = max(range(1, len(points) - 1), key=lambda i: off(points[i]))
    if off(points[far]) <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[:far + 1], tolerance)[:-1] + simplify(points[far:], tolerance)


def rings_of(el: dict) -> tuple[list, list]:
    """(contornos, agujeros) de un elemento de fetch()."""
    def line(geometry):
        return [(g["lat"], g["lon"]) for g in geometry]
    if el["type"] == "way":
        return stitch([line(el["geometry"])]), []
    ways = [m for m in el["members"] if m["type"] == "way" and m.get("geometry")]
    return (stitch([line(m["geometry"]) for m in ways if m["role"] != "inner"]),
            stitch([line(m["geometry"]) for m in ways if m["role"] == "inner"]))


def build(raw: dict) -> list[dict]:
    elements = {f"{e['type']}/{e['id']}": e for e in raw["elements"]}
    out = []
    for slug, name, category, department, ha, source in AREAS:
        area = {"slug": slug, "name": name, "category": category, "department": department, "hectares": ha,
                "summary": SUMMARIES[slug]}
        if isinstance(source, tuple):
            out.append({**area, "lat": source[0], "lng": source[1]})
            continue
        outer, inner = rings_of(elements[source])
        measured = sum(map(hectares, outer)) - sum(map(hectares, inner))
        expected = OUTLINE_HECTARES.get(slug, ha)
        if expected and abs(measured - expected) / expected > AREA_TOLERANCE:
            raise SystemExit(f"{name}: el contorno da {measured:.0f} ha y lo oficial son {expected}")
        print(f"{name}: {measured:.0f} ha (oficial: {ha})")
        # Un área chica (Grutas del Palacio) con la tolerancia de una grande
        # quedaría en un triángulo.
        span = max(max(p[i] for r in outer for p in r) - min(p[i] for r in outer for p in r) for i in (0, 1))
        tolerance = min(TOLERANCE, span / 200)
        rings = [[[round(lat, 5), round(lng, 5)] for lat, lng in simplify(r, tolerance)] for r in outer + inner]
        # Polygon de Leaflet con regla par-impar: los agujeros van sueltos.
        rings = [r for r in rings if len(r) > 3]
        biggest = max(outer, key=hectares)
        out.append({**area,
                    "lat": round((min(p[0] for p in biggest) + max(p[0] for p in biggest)) / 2, 5),
                    "lng": round((min(p[1] for p in biggest) + max(p[1] for p in biggest)) / 2, 5),
                    "rings": rings})
    return out


def main() -> None:
    raw_path = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if raw_path and raw_path.exists():
        raw = json.loads(raw_path.read_text(encoding="utf-8"))
    else:
        raw = fetch()
        if raw_path:
            raw_path.write_text(json.dumps(raw, ensure_ascii=False), encoding="utf-8")
    areas = build(raw)
    OUT.write_text(json.dumps(areas, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(areas)} áreas -> {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
