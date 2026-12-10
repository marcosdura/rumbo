"""Las localidades de Uruguay (ciudades, pueblos, balnearios y parajes), para
buscar "cerca de La Pedrera": GET /localities/suggest las sugiere en el
buscador y GET /spots?near=la-pedrera trae los lugares a menos de
NEAR_RADIUS_KM, los más cercanos primero.

La lista es fija: data/localidades.json, sacada de OpenStreetMap
(© colaboradores de OpenStreetMap, ODbL) con scripts/localidades_osm.py.
Son unas pocas miles: se carga una vez y se busca en memoria."""
import json
import math
from functools import lru_cache
from pathlib import Path
from typing import Optional, TypedDict

from text_search import normalize, words

DATA_FILE = Path(__file__).parent / "data" / "localidades.json"

# Hasta dónde se busca alrededor de una localidad.
NEAR_RADIUS_KM = 25.0
SUGGEST_LIMIT = 4

# Las más importantes primero cuando el nombre empieza igual ("San" sugiere
# San José de Mayo antes que un paraje).
KIND_RANK = {"city": 0, "town": 1, "village": 2, "suburb": 3, "hamlet": 4, "locality": 5}


class Locality(TypedDict, total=False):
    slug: str
    name: str
    department: str
    kind: str
    lat: float
    lng: float
    population: int  # si OpenStreetMap la tiene


@lru_cache(maxsize=1)
def _all() -> tuple[list[Locality], dict[str, Locality], list[str]]:
    with open(DATA_FILE, encoding="utf-8") as f:
        items: list[Locality] = json.load(f)
    by_slug = {loc["slug"]: loc for loc in items}
    folded = [normalize(loc["name"]) for loc in items]
    return items, by_slug, folded


def find(slug: Optional[str]) -> Optional[Locality]:
    if not slug:
        return None
    return _all()[1].get(slug)


def suggest(q: str, limit: int = SUGGEST_LIMIT) -> list[Locality]:
    """Las localidades cuyo nombre tiene todas las palabras escritas, sin
    importar tildes ni mayúsculas. Primero las que empiezan así, después las
    que tienen una palabra que empieza así ("pedr": La Pedrera), y dentro de
    cada grupo las más importantes (ciudad, pueblo, paraje), las más pobladas
    (La Paloma de Rocha antes que la de Durazno) y por nombre."""
    terms = words(q)
    if not terms:
        return []
    items, _, folded = _all()
    start = " ".join(terms)

    def tier(name: str) -> int:
        if name.startswith(start):
            return 0
        return 1 if f" {start}" in f" {name}" else 2

    found = [
        (tier(name), KIND_RANK.get(loc["kind"], 9), -loc.get("population", 0), name, loc)
        for loc, name in zip(items, folded)
        if all(t in name for t in terms)
    ]
    found.sort(key=lambda f: f[:4])
    return [f[4] for f in found[:limit]]


def box(loc: Locality, radius_km: float = NEAR_RADIUS_KM) -> tuple[float, float, float, float]:
    """El recuadro que contiene el círculo: (lat_min, lat_max, lng_min, lng_max)."""
    dlat = radius_km / 111.0
    dlng = radius_km / (111.0 * max(math.cos(math.radians(loc["lat"])), 0.01))
    return loc["lat"] - dlat, loc["lat"] + dlat, loc["lng"] - dlng, loc["lng"] + dlng


def public(loc: Locality) -> dict:
    return {k: loc[k] for k in ("slug", "name", "department", "kind", "lat", "lng")}
