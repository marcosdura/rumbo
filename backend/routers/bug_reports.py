"""Reportes de problemas de la página: alguien avisa que algo no anda, no
carga o se ve mal. Sin servicios de monitoreo de afuera: lo cuenta quien lo
vio, desde el botón "Reportar un problema".

- Con o sin cuenta (un problema puede ser justo el de entrar). Sin cuenta,
  el tope por IP es el mismo.
- La página y el navegador los manda la app sola.
- El admin los ve en su panel (los abiertos primero) y los marca resueltos;
  si quien avisó tenía cuenta, le llega una notificación.
"""
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from auth import get_current_admin_user, get_current_user
from database import get_db
from limiter import limiter
from models import BugReport
from notifications import notify, notify_admin

router = APIRouter(tags=["bug-reports"])

# Cuántos resueltos se muestran debajo de los abiertos.
RECENT_RESOLVED = 30


class BugReportCreate(BaseModel):
    description: str = Field(min_length=1, max_length=2000)
    page: Optional[str] = Field(default=None, max_length=500)
    user_agent: Optional[str] = Field(default=None, max_length=300)


class BugReportResolve(BaseModel):
    resolution: Optional[str] = Field(default=None, max_length=500)


def clean_page(page: str | None) -> str | None:
    """Solo una ruta del sitio ("/search?activity=Surf"), no una dirección
    cualquiera: es lo que se muestra como link en el panel."""
    page = (page or "").strip()
    if not page.startswith("/") or page.startswith("//"):
        return None
    return page


def serialize(r: BugReport) -> dict:
    return {
        "id": r.id,
        "description": r.description,
        "page": r.page,
        "user_agent": r.user_agent,
        "reporter_email": r.reporter_email,
        "status": r.status,
        "resolution": r.resolution,
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "resolved_at": r.resolved_at.isoformat() if r.resolved_at else None,
    }


@router.post("/bug-reports", status_code=201)
@limiter.limit("10/hour")
def create_bug_report(request: Request, body: BugReportCreate, db: Session = Depends(get_db),
                      user: Optional[dict] = Depends(get_current_user)):
    description = body.description.strip()
    if len(description) < 10:
        raise HTTPException(status_code=422, detail="Contanos un poco más qué pasó, así lo podemos encontrar.")
    report = BugReport(
        description=description,
        page=clean_page(body.page),
        user_agent=(body.user_agent or "").strip() or None,
        reporter_email=user.get("email") if user else None,
        status="open",
    )
    db.add(report)
    where = f" en {report.page}" if report.page else ""
    notify_admin(db, "admin_bug_report", f"Problema reportado{where}", body=description[:140])
    db.commit()
    return {"ok": True}


@router.get("/admin/bug-reports")
def list_bug_reports(db: Session = Depends(get_db), admin: dict = Depends(get_current_admin_user)):
    """Los abiertos (el más viejo primero: lleva más esperando) y los últimos
    resueltos."""
    open_ = db.query(BugReport).filter(BugReport.status == "open").order_by(BugReport.created_at.asc(), BugReport.id).all()
    resolved = (
        db.query(BugReport).filter(BugReport.status == "resolved")
        .order_by(BugReport.resolved_at.desc(), BugReport.id.desc()).limit(RECENT_RESOLVED).all()
    )
    return {"open": [serialize(r) for r in open_], "resolved": [serialize(r) for r in resolved]}


@router.post("/admin/bug-reports/{report_id}/resolve")
@limiter.limit("60/minute")
def resolve_bug_report(request: Request, report_id: int, body: BugReportResolve, db: Session = Depends(get_db),
                       admin: dict = Depends(get_current_admin_user)):
    report = db.query(BugReport).filter(BugReport.id == report_id).with_for_update().first()
    if not report:
        raise HTTPException(status_code=404, detail="No encontramos ese reporte.")
    if report.status == "resolved":
        raise HTTPException(status_code=409, detail="Ya estaba resuelto.")
    report.status = "resolved"
    report.resolution = (body.resolution or "").strip() or None
    report.resolved_at = datetime.now(timezone.utc)
    report.resolved_by = admin.get("email")
    notify(db, report.reporter_email, "bug_report_resolved", "Arreglamos el problema que nos avisaste",
           body=report.resolution or "¡Gracias por avisar!", link=report.page)
    db.commit()
    return serialize(report)


@router.post("/admin/bug-reports/{report_id}/reopen")
@limiter.limit("60/minute")
def reopen_bug_report(request: Request, report_id: int, db: Session = Depends(get_db),
                      admin: dict = Depends(get_current_admin_user)):
    """Por si se marcó resuelto sin querer, o volvió a pasar."""
    report = db.query(BugReport).filter(BugReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="No encontramos ese reporte.")
    report.status = "open"
    report.resolved_at = None
    report.resolved_by = None
    db.commit()
    return serialize(report)
