"""Los datos fijos de Uruguay que validan un lugar: sus departamentos y el
recuadro donde caen sus coordenadas. Sin base de datos: lo usan también los
scripts (scripts/localidades_osm.py)."""
from typing import Optional

from text_search import normalize

DEPARTMENTS = [
    "Artigas", "Canelones", "Cerro Largo", "Colonia", "Durazno", "Flores", "Florida",
    "Lavalleja", "Maldonado", "Montevideo", "Paysandú", "Río Negro", "Rivera", "Rocha",
    "Salto", "San José", "Soriano", "Tacuarembó", "Treinta y Tres",
]

# Uruguay con un margen: una coordenada fuera de esto es casi seguro un error
# (lat y lng invertidas, un signo de menos que falta).
LAT_RANGE = (-35.2, -29.9)
LNG_RANGE = (-58.6, -52.9)


def department_named(name: Optional[str]) -> Optional[str]:
    """El departamento como se escribe ("paysandu" -> "Paysandú"), o None
    si no es uno."""
    if not name:
        return None
    return next((d for d in DEPARTMENTS if normalize(d) == normalize(name)), None)


def in_uruguay(lat: float, lng: float) -> bool:
    return LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LNG_RANGE[0] <= lng <= LNG_RANGE[1]
