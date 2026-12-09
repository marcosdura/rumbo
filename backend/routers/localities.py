"""Las localidades para buscar "cerca de": las sugiere el campo "Dónde" del
buscador y la búsqueda pide la elegida (nombre y dónde centrar el mapa).
Los lugares cercanos los trae GET /spots?near=<slug>."""
from fastapi import APIRouter, HTTPException, Query, Request, Response

import localities
from limiter import limiter

router = APIRouter()


@router.get("/localities/suggest")
@limiter.limit("60/minute")
def suggest_localities(request: Request, q: str = Query(min_length=2, max_length=80)):
    return [localities.public(loc) for loc in localities.suggest(q)]


@router.get("/localities/{slug}")
def get_locality(slug: str, response: Response):
    loc = localities.find(slug)
    if not loc:
        raise HTTPException(status_code=404, detail="No conocemos esa localidad")
    # La lista no cambia entre deploys.
    response.headers["Cache-Control"] = "public, max-age=86400"
    return {**localities.public(loc), "radius_km": localities.NEAR_RADIUS_KM}
