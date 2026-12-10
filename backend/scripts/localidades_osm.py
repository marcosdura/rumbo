"""Arma data/localidades.json (lo que usa localities.py) a partir de
OpenStreetMap: las ciudades, pueblos, balnearios y parajes de cada
departamento. Datos © colaboradores de OpenStreetMap (ODbL).

    py scripts/localidades_osm.py            # pide a Overpass y escribe
    py scripts/localidades_osm.py raw.json   # si raw.json existe, desde ahí;
                                             # si no, pide y la guarda ahí

Overpass a veces está saturado (502): se reintenta con espera creciente y
alternando servidores."""
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from slugs import generate_slug  # noqa: E402
from text_search import normalize as fold  # noqa: E402

# Los de place_import.py (que no se importa: abre la base).
DEPARTMENTS = [
    "Artigas", "Canelones", "Cerro Largo", "Colonia", "Durazno", "Flores", "Florida",
    "Lavalleja", "Maldonado", "Montevideo", "Paysandú", "Río Negro", "Rivera", "Rocha",
    "Salto", "San José", "Soriano", "Tacuarembó", "Treinta y Tres",
]
LAT_RANGE = (-35.2, -29.9)
LNG_RANGE = (-58.6, -52.9)

OUT = Path(__file__).resolve().parent.parent / "data" / "localidades.json"
SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
KINDS = ("city", "town", "village", "suburb", "hamlet", "locality")

QUERY = """
[out:json][timeout:180];
area["ISO3166-1"="UY"][admin_level=2]->.uy;
rel(area.uy)["admin_level"="4"]["boundary"="administrative"];
map_to_area->.deps;
foreach.deps->.d(
  .d out tags;
  node(area.d)["place"~"^(%s)$"]["name"];
  out;
);
""" % "|".join(KINDS)


def fetch() -> dict:
    data = urllib.parse.urlencode({"data": QUERY}).encode()
    wait = 15
    for _ in range(6):
        for server in SERVERS:
            req = urllib.request.Request(server, data=data, headers={"User-Agent": "rumbo-data-import"})
            try:
                with urllib.request.urlopen(req, timeout=240) as r:
                    body = json.load(r)
                if body.get("elements"):
                    return body
            except Exception as e:  # 502, tiempo agotado, HTML de error
                print(f"{server}: {e}", file=sys.stderr)
        time.sleep(wait)
        wait *= 2
    raise SystemExit("Overpass no respondió")


def population(tags: dict) -> int | None:
    """La población, si OpenStreetMap la tiene (la mitad, más o menos): para
    desempatar dos con el mismo nombre (La Paloma de Rocha y la de Durazno)."""
    digits = "".join(c for c in tags.get("population", "") if c.isdigit())
    return int(digits) if digits else None


def build(raw: dict) -> list[dict]:
    """La respuesta trae, por departamento, su área (con el nombre) y
    después sus localidades."""
    department = None
    found: list[dict] = []
    for el in raw["elements"]:
        tags = el.get("tags", {})
        if el["type"] == "area":
            name = tags.get("name", "").replace("Departamento de ", "")
            department = next((d for d in DEPARTMENTS if fold(d) == fold(name)), None)
            continue
        if el["type"] != "node" or not department:
            continue
        lat, lng = el["lat"], el["lon"]
        if not (LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LNG_RANGE[0] <= lng <= LNG_RANGE[1]):
            continue
        found.append({
            "name": tags["name"].strip(), "department": department, "kind": tags["place"],
            "lat": round(lat, 5), "lng": round(lng, 5), "population": population(tags),
        })

    # El mismo nombre dos veces en un departamento (un nodo de pueblo y otro
    # de paraje): queda el más importante.
    rank = {k: i for i, k in enumerate(KINDS)}
    best: dict[tuple[str, str], dict] = {}
    for loc in found:
        key = (fold(loc["name"]), loc["department"])
        if key not in best or rank[loc["kind"]] < rank[best[key]["kind"]]:
            best[key] = loc
    items = sorted(best.values(), key=lambda l: (fold(l["name"]), l["department"]))

    # El slug es el nombre. Si se repite en otro departamento, se lo queda la
    # más importante (La Pedrera de Rocha, pueblo, y no el paraje de Cerro
    # Largo) y las otras llevan el departamento ("la-pedrera-cerro-largo").
    # Si empatan, todas lo llevan.
    groups: dict[str, list[dict]] = {}
    for loc in items:
        groups.setdefault(generate_slug(loc["name"]), []).append(loc)
    for slug, group in groups.items():
        best_rank = min(rank[l["kind"]] for l in group)
        winners = [l for l in group if rank[l["kind"]] == best_rank]
        for loc in group:
            alone = len(group) == 1 or (len(winners) == 1 and loc is winners[0])
            loc["slug"] = slug if alone else f"{slug}-{generate_slug(loc['department'])}"
    keys = ("slug", "name", "department", "kind", "lat", "lng")
    return [{**{k: loc[k] for k in keys}, **({"population": loc["population"]} if loc["population"] else {})} for loc in items]


def main() -> None:
    raw_path = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if raw_path and raw_path.exists():
        with open(raw_path, encoding="utf-8") as f:
            raw = json.load(f)
    else:
        raw = fetch()
        if raw_path:
            with open(raw_path, "w", encoding="utf-8") as f:
                json.dump(raw, f, ensure_ascii=False)
    items = build(raw)
    OUT.parent.mkdir(exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(items, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    by_kind: dict[str, int] = {}
    for loc in items:
        by_kind[loc["kind"]] = by_kind.get(loc["kind"], 0) + 1
    print(f"{len(items)} localidades -> {OUT}  {by_kind}")


if __name__ == "__main__":
    main()
