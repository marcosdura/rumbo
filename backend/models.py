from sqlalchemy import CheckConstraint, Column, Integer, String, ForeignKey, Float, Boolean, Date, DateTime, UniqueConstraint, Index, JSON, Text, Numeric, text, true, false
from database import Base
from sqlalchemy import event
from sqlalchemy.orm import Session, relationship, with_loader_criteria
from datetime import datetime, timezone
from sqlalchemy.sql import func


class ReviewedContent:
    """Modelos que pueden ser un aporte pendiente de revisión: experiencias,
    unidades de glamping, rutas, sectores, vías, surf y kayak. Ver
    contributions.py y hide_pending_contributions al final de este archivo.
    """
    # False = aporte pendiente (existe pero el público no lo ve).
    # server_default true: todo lo cargado antes de la revisión de aportes
    # quedó aprobado.
    is_approved = Column(Boolean, nullable=False, default=True, server_default=true(), index=True)


class SpotDB(Base):
    __tablename__ = "spots"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String)
    # El nombre en minúsculas y sin tildes, para buscar (text_search.py). Lo
    # mantiene keep_name_search, abajo.
    name_search = Column(String, nullable=True, index=True)
    description = Column(String)
    department = Column(String, index=True)
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    price = Column(Integer, nullable=True)

    email = Column(String, nullable=True)
    instagram = Column(String, nullable=True)
    whatsapp = Column(String, nullable=True)
    owner_email = Column(String, nullable=True, index=True)
    owner_phone = Column(String, nullable=True)
    is_approved = Column(Boolean, default=False, index=True)
    # NULL = spot normal. Con fecha = el dueño borró su cuenta ese día: el
    # spot se desactiva (deja de mostrarse públicamente) en vez de borrarse,
    # y pasa a la pestaña "Cuentas eliminadas" del panel admin.
    owner_deleted_at = Column(DateTime(timezone=True), nullable=True, index=True)
    # Rechazado (spot nuevo) o despublicado (spot que estaba aprobado) por el
    # admin, con el motivo que ve el dueño. Con fecha = esperando que el
    # dueño corrija y lo vuelva a enviar (POST /spots/{id}/resubmit); NULL =
    # pendiente normal o aprobado.
    rejection_reason = Column(String, nullable=True)
    rejected_at      = Column(DateTime(timezone=True), nullable=True)
    slug = Column(String, unique=True, nullable=True)
    # Índice: es la columna de ORDER BY de get_spots — ordenar + LIMIT/OFFSET
    # sin índice acá es el peor caso posible para paginar.
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)
    # Última vez que cambió la información pública del lugar: sus datos, fotos,
    # detalles, rutas, sectores, vías o experiencias, o se aprobó un aporte.
    # La mantiene sola touch_spot_info (abajo); la página muestra "Última
    # actualización". Las reseñas y las visitas no cuentan.
    info_updated_at = Column(DateTime(timezone=True), nullable=True)

    # None = abierto todo el año
    season_start = Column(Integer, nullable=True)  # 1–12
    season_end   = Column(Integer, nullable=True)  # 1–12

    is_public        = Column(Boolean, nullable=True)  # True=público, False=privado
    public_transport = Column(String, nullable=True)   # "si" | "no" | "nose"
    # Lo cargó alguien que no es el responsable ni el dueño (un visitante):
    # mientras está en revisión lo maneja esa persona; aprobado, pasa al
    # admin, como las playas (ownership.is_admin_managed).
    suggested_by_visitor = Column(Boolean, nullable=False, default=False, server_default=false())
    # Quién lo sugirió como visitante. Queda aunque el lugar pase al admin (o
    # a quien lo reclame): es lo que muestra "Lugares que sugeriste".
    suggested_by_email   = Column(String, nullable=True, index=True)
    # Información práctica para cualquier lugar; null = "no sé". Reemplaza a
    # trekking_details.pet_friendly/signal, glamping_amenities.pet_friendly y
    # al amenity "Acepta mascotas" (la migración 0013 copió esos datos acá).
    pets_allowed         = Column(Boolean, nullable=True)
    reservation_required = Column(Boolean, nullable=True)
    cell_signal          = Column(Boolean, nullable=True)
    
    category_id = Column(Integer, ForeignKey("categories.id"), index=True)
    category = relationship("Category", back_populates="spots")
    # cascade="all, delete-orphan" en todas estas: borrar un spot borra todo
    # lo que cuelga de él a nivel ORM (SQLAlchemy arma el orden de DELETEs
    # solo), sin tocar el schema real de Postgres ni requerir migración —
    # antes, delete_spot hacía un DELETE FROM spots crudo que rompía con
    # IntegrityError apenas el spot tenía cualquier fila asociada.
    spot_categories = relationship("SpotCategory", uselist=True, back_populates="spot", cascade="all, delete-orphan")
    amenities = relationship("SpotAmenity", back_populates="spot", cascade="all, delete-orphan")
    camping_detail  = relationship("CampingDetail",  uselist=False, back_populates="spot", cascade="all, delete-orphan")
    glamping_detail = relationship("GlampingDetail", uselist=True, back_populates="spot", cascade="all, delete-orphan")
    glamping_amenities = relationship("GlampingAmenity", uselist=False, back_populates="spot", cascade="all, delete-orphan")
    trekking_detail = relationship("TrekkingDetail", uselist=False, back_populates="spot", cascade="all, delete-orphan")
    motorhome_detail = relationship("MotorhomeDetail", uselist=False, back_populates="spot", cascade="all, delete-orphan")
    # Una escuela de surf o un servicio de kayak es un lugar más; esto es lo
    # propio de cada uno (antes colgaban de una playa o laguna, aparte).
    surf_detail = relationship("SurfDetail", uselist=False, back_populates="spot", cascade="all, delete-orphan")
    kayak_service_detail = relationship("KayakServiceDetail", uselist=False, back_populates="spot", cascade="all, delete-orphan")
    routes = relationship("Route", back_populates="spot", cascade="all, delete-orphan")
    climbing_sectors = relationship("ClimbingSector", back_populates="spot", cascade="all, delete-orphan")
    images = relationship("SpotImage", back_populates="spot", cascade="all, delete-orphan")
    favorites = relationship("Favorite", back_populates="spot", cascade="all, delete-orphan")
    reviews = relationship("Review", back_populates="spot", cascade="all, delete-orphan")
    experiences = relationship("Experience", back_populates="spot", cascade="all, delete-orphan")
    change_requests = relationship("SpotChangeRequest", back_populates="spot", cascade="all, delete-orphan")
    contributions = relationship("Contribution", back_populates="spot", cascade="all, delete-orphan")
    reports = relationship("Report", back_populates="spot", cascade="all, delete-orphan")


class SpotChangeRequest(Base):
    """Pedido de cambio sobre un spot YA aprobado. Los campos sensibles
    (nombre, descripción, fotos nuevas) no se escriben en SpotDB: quedan acá
    hasta que el admin aprueba, así el público sigue viendo la versión
    aprobada sin tocar ningún endpoint de lectura. La lógica vive en
    spot_changes.py.

    changes es un JSON con solo lo que cambió:
      {"name": {"from": "...", "to": "..."},
       "description": {"from": "...", "to": "..."},
       "photos_added": ["rumbo/spots/12/ab12...", ...]}
    Las fotos de photos_added ya están subidas a Cloudinary pero sin fila en
    spot_images, así que no se ven en ningún lado hasta aprobarse.
    """
    __tablename__ = "spot_change_requests"

    # Un solo pedido pendiente por spot. Índice único PARCIAL: los aprobados,
    # rechazados y cancelados quedan como historial sin chocar entre sí.
    # spot_changes.py devuelve 409 antes de llegar acá; esto cubre la carrera
    # de dos requests simultáneos (ej. doble click en Guardar).
    __table_args__ = (
        Index(
            "uq_spot_change_pending", "spot_id", unique=True,
            postgresql_where=text("status = 'pending'"),
            sqlite_where=text("status = 'pending'"),
        ),
    )

    id           = Column(Integer, primary_key=True, index=True)
    spot_id      = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), nullable=False, index=True)
    requested_by = Column(String, nullable=False)  # email del dueño
    # "pending" | "approved" | "rejected" | "cancelled"
    status       = Column(String, nullable=False, default="pending", index=True)
    changes      = Column(JSON, nullable=False)
    # Comentario opcional del admin al rechazar; el dueño lo ve en su dashboard.
    reject_reason = Column(String, nullable=True)
    created_at   = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    resolved_at  = Column(DateTime(timezone=True), nullable=True)
    resolved_by  = Column(String, nullable=True)
    # El dueño ve "aprobado"/"rechazado" en su dashboard hasta cerrarlo.
    # NULL = todavía no lo cerró (o el pedido sigue pendiente).
    owner_dismissed_at = Column(DateTime(timezone=True), nullable=True)

    spot = relationship("SpotDB", back_populates="change_requests")


class Notification(Base):
    """Aviso dentro de la app (notifications.py): la campanita del Navbar."""
    __tablename__ = "notifications"
    __table_args__ = (
        # La consulta de siempre: las no leídas de un usuario.
        Index("ix_notifications_user_unread", "user_email", "read_at"),
    )

    id         = Column(Integer, primary_key=True, index=True)
    user_email = Column(String, nullable=False, index=True)
    # spot_approved | spot_rejected | change_approved | ... (texto libre:
    # el frontend solo lo usa para el ícono).
    kind       = Column(String, nullable=False)
    title      = Column(String, nullable=False)
    body       = Column(String, nullable=True)
    # A dónde lleva al tocarla (ruta del frontend).
    link       = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    read_at    = Column(DateTime(timezone=True), nullable=True)


class UploadTicket(Base):
    """Un permiso de subida a Cloudinary (uploads.py): quién pidió subir qué
    archivo y cuándo. Sirve para el tope por usuario y para borrar de
    Cloudinary lo que se subió y nunca quedó registrado en Rumbo. Sin FK al
    lugar: si el lugar se borra, el archivo huérfano igual hay que limpiarlo."""
    __tablename__ = "upload_tickets"

    id         = Column(Integer, primary_key=True)
    public_id  = Column(String, nullable=False, unique=True)
    spot_id    = Column(Integer, nullable=False)
    user_email = Column(String, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)


class SpotView(Base):
    """Una visita a la página de un lugar: una por persona, por lugar y por
    día (views.py). Sin IPs ni emails: viewer_hash es un hash con sal del
    día. Se junta para sumarla a la métrica de populares (home.py) cuando
    haya datos suficientes."""
    __tablename__ = "spot_views"
    __table_args__ = (UniqueConstraint("spot_id", "day", "viewer_hash", name="uq_spot_view_daily"),)

    id          = Column(Integer, primary_key=True)
    spot_id     = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), nullable=False, index=True)
    day         = Column(Date, nullable=False, index=True)
    viewer_hash = Column(String(64), nullable=False)


class SpotClaim(Base):
    """Pedido de alguien que dice ser el responsable o dueño de un lugar que
    sugirió un visitante (spots.suggested_by_visitor). Lo decide el admin
    (claims.py); si lo aprueba, el lugar pasa a ser de esa persona."""
    __tablename__ = "spot_claims"
    # Un pedido en revisión por persona y por lugar.
    __table_args__ = (
        Index(
            "uq_claim_pending", "spot_id", "user_email", unique=True,
            postgresql_where=text("status = 'pending'"),
            sqlite_where=text("status = 'pending'"),
        ),
    )

    id            = Column(Integer, primary_key=True, index=True)
    spot_id       = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), nullable=False, index=True)
    user_email    = Column(String, nullable=False, index=True)
    # Cómo verificarlo (opcional): su rol, un teléfono, una web...
    message       = Column(String, nullable=True)
    # pending | approved | rejected
    status        = Column(String, nullable=False, default="pending", index=True)
    reject_reason = Column(String, nullable=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    resolved_at   = Column(DateTime(timezone=True), nullable=True)
    # Quien lo pidió cerró el aviso del resultado en "Mis pedidos".
    user_dismissed_at = Column(DateTime(timezone=True), nullable=True)

    spot = relationship("SpotDB")


class Report(Base):
    """Un reporte de un usuario sobre algo publicado: un spot, una reseña o
    una escuela/kayak (reports.py). Solo avisa: nada se oculta por cantidad
    de reportes, siempre decide el admin."""
    __tablename__ = "reports"
    # Un reporte abierto por persona, cosa reportada y motivo (reports.py es
    # más estricto: solo los de datos se suman a otro).
    __table_args__ = (
        Index(
            "uq_report_open", "reporter_email", "target_kind", "target_id", "reason", unique=True,
            postgresql_where=text("status = 'open'"),
            sqlite_where=text("status = 'open'"),
        ),
    )

    id             = Column(Integer, primary_key=True, index=True)
    # spot | review | surf_review | kayak_review | surf_school | kayak
    target_kind    = Column(String, nullable=False)
    # Sin FK: apunta a tablas distintas según target_kind.
    target_id      = Column(Integer, nullable=False)
    # Lugar al que pertenece (para agruparlo y enlazarlo). Borrar el lugar
    # borra sus reportes.
    spot_id        = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), nullable=False, index=True)
    reporter_email = Column(String, nullable=False, index=True)
    # missing_info | wrong_info | suggest_change | false_info | offensive | spam
    # | wrong_photos | closed | other
    reason         = Column(String, nullable=False)
    comment        = Column(String, nullable=True)
    # missing_info / wrong_info: los datos marcados en la lista
    # ([{key, group, label, current, value}], schemas.ReportItem).
    items          = Column(JSON, nullable=True)
    # open | dismissed | actioned
    status         = Column(String, nullable=False, default="open", index=True)
    # Qué hizo el admin: dismissed | unpublished | deleted
    resolution     = Column(String, nullable=True)
    created_at     = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    resolved_at    = Column(DateTime(timezone=True), nullable=True)
    resolved_by    = Column(String, nullable=True)

    spot = relationship("SpotDB", back_populates="reports")


class BugReport(Base):
    """Un problema de la página que avisa alguien (bug_reports.py): algo que
    no anda, no carga o se ve mal. Con o sin cuenta. Lo ve el admin en su
    panel y lo marca resuelto; si quien avisó tenía cuenta, se entera."""
    __tablename__ = "bug_reports"

    id             = Column(Integer, primary_key=True, index=True)
    description    = Column(Text, nullable=False)
    # Dónde estaba (la ruta de la página) y con qué navegador: lo que hace
    # falta para reproducirlo, sin pedírselo a quien avisa.
    page           = Column(String(500), nullable=True)
    user_agent     = Column(String(300), nullable=True)
    reporter_email = Column(String, nullable=True, index=True)
    # open | resolved
    status         = Column(String, nullable=False, default="open", index=True)
    # Lo que el admin anota al resolverlo (lo ve quien avisó).
    resolution     = Column(String(500), nullable=True)
    created_at     = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    resolved_at    = Column(DateTime(timezone=True), nullable=True)
    resolved_by    = Column(String, nullable=True)


class Contribution(Base):
    """Registro de un aporte (algo nuevo sumado a un spot ya aprobado) y su
    revisión. El aporte en sí vive en su tabla de siempre con is_approved =
    False; esta tabla guarda quién lo propuso, el estado y el motivo de
    rechazo. Al rechazar, el elemento se borra pero este registro queda, para
    que el autor vea el resultado en /profile. La lógica vive en
    contributions.py.
    """
    __tablename__ = "contributions"

    id           = Column(Integer, primary_key=True, index=True)
    # experience | glamping_unit | trekking_route | climbing_sector |
    # climbing_route | surf_school | kayak
    kind         = Column(String, nullable=False)
    # Id en la tabla del aporte. Sin FK: apunta a tablas distintas según
    # kind, y después de un rechazo el elemento ya no existe.
    item_id      = Column(Integer, nullable=False)
    spot_id      = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), nullable=False, index=True)
    author_email = Column(String, nullable=False, index=True)
    # "pending" | "approved" | "rejected" | "withdrawn"
    status       = Column(String, nullable=False, default="pending", index=True)
    # Nombre del elemento al proponerlo: sigue sirviendo para mostrar el
    # aporte aunque se haya rechazado y borrado.
    title        = Column(String, nullable=False)
    reject_reason = Column(String, nullable=True)
    created_at   = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    resolved_at  = Column(DateTime(timezone=True), nullable=True)
    resolved_by  = Column(String, nullable=True)
    # El autor ve el resultado en /profile hasta cerrarlo.
    author_dismissed_at = Column(DateTime(timezone=True), nullable=True)

    spot = relationship("SpotDB", back_populates="contributions")


class Category(Base):
    __tablename__ = "categories"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True)

    spots = relationship("SpotDB", back_populates="category")
    spot_categories = relationship("SpotCategory", uselist=True, back_populates="category")


class SpotCategory(Base):
    __tablename__ = "spot_categories"

    spot_id     = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), primary_key=True)
    category_id = Column(Integer, ForeignKey("categories.id", ondelete="CASCADE"), primary_key=True)
    is_primary  = Column(Boolean, default=False, nullable=False)

    spot     = relationship("SpotDB", back_populates="spot_categories")
    category = relationship("Category", back_populates="spot_categories")

class GlampingDetail(ReviewedContent, Base):
    __tablename__ = "glamping_details"

    id = Column(Integer, primary_key=True)
    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), index=True)

    accommodation_type = Column(String, nullable=True)   # domo | carpa | cabaña | treehouse | otro
    capacity = Column(Integer, nullable=True)
    price_per_night = Column(Float, nullable=True)
    min_nights = Column(Integer, nullable=True)

    spot = relationship("SpotDB", back_populates="glamping_detail")


class GlampingAmenity(Base):
    __tablename__ = "glamping_amenities"

    id = Column(Integer, primary_key=True)
    glamping_id = Column(Integer, ForeignKey("glamping_details.id", ondelete="CASCADE"), unique=True)
    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), unique=True)

    private_bathroom   = Column(Boolean, nullable=True)
    electricity        = Column(Boolean, nullable=True)
    wifi               = Column(Boolean, nullable=True)
    breakfast_included = Column(Boolean, nullable=True)
    pet_friendly       = Column(Boolean, nullable=True)
    heating            = Column(Boolean, nullable=True)
    air_conditioning   = Column(Boolean, nullable=True)
    kitchen            = Column(Boolean, nullable=True)
    towels_included    = Column(Boolean, nullable=True)
    parking            = Column(Boolean, nullable=True)

    spot = relationship("SpotDB", back_populates="glamping_amenities")


class CampingDetail(Base):
    __tablename__ = "camping_details"

    id = Column(Integer, primary_key=True)
    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), unique=True)
    price = Column(Float)

    spot = relationship("SpotDB", back_populates="camping_detail")


class MotorhomeDetail(Base):
    __tablename__ = "motorhome_details"

    id = Column(Integer, primary_key=True)
    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), unique=True, nullable=False)

    capacity         = Column(Integer, nullable=True)
    surface_type     = Column(String, nullable=True)
    has_water        = Column(Boolean, nullable=True)
    has_electricity  = Column(Boolean, nullable=True)
    has_dump_station = Column(Boolean, nullable=True)
    max_stay_nights  = Column(Integer, nullable=True)

    spot = relationship("SpotDB", back_populates="motorhome_detail")

class SurfDetail(Base):
    """Lo propio de una escuela de surf, que es un lugar de categoría Surf
    (fotos, reseñas, contacto, precio y temporada son los del lugar). Antes
    la escuela colgaba de una playa y tenía todo aparte (tabla surf_beach)."""
    __tablename__ = "surf_details"

    id = Column(Integer, primary_key=True)
    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), unique=True, nullable=False)

    class_type        = Column(String, nullable=True)      # grupal | privada | intensivo
    duration          = Column(Float, nullable=True)       # horas por clase
    equipment_include = Column(Boolean, nullable=True)     # None = no sé
    levels            = Column(JSON, nullable=True)        # principiante | intermedio | avanzado
    languages         = Column(JSON, nullable=True)        # espanol | ingles | portugues | otro
    price_note        = Column(String(60), nullable=True)  # "por clase", "por hora"...
    operates_at       = Column(String(200), nullable=True) # dónde opera, en texto libre
    # El id que tenía como escuela (tabla surf_beach): para redirigir las
    # direcciones viejas /surf/<nombre>-<id>.
    legacy_id = Column(Integer, nullable=True, index=True)

    spot = relationship("SpotDB", back_populates="surf_detail")


class KayakServiceDetail(Base):
    """Lo propio de un servicio de kayak, que es un lugar de categoría Kayak
    (como SurfDetail). Antes colgaba de una laguna (tabla kayak_details)."""
    __tablename__ = "kayak_service_details"

    id = Column(Integer, primary_key=True)
    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), unique=True, nullable=False)

    water_type           = Column(String, nullable=True)      # rio | lago | mar
    difficulty           = Column(String, nullable=True)      # facil | intermedio | dificil
    duration             = Column(Float, nullable=True)       # horas
    kayak_type           = Column(String, nullable=True)      # travesia | recreativo | rapido
    rental_available     = Column(Boolean, nullable=True)     # None = no sé
    includes_guide       = Column(Boolean, nullable=True)
    includes_life_jacket = Column(Boolean, nullable=True)
    price_note           = Column(String(60), nullable=True)
    operates_at          = Column(String(200), nullable=True)
    legacy_id = Column(Integer, nullable=True, index=True)    # id en kayak_details

    spot = relationship("SpotDB", back_populates="kayak_service_detail")


class TrekkingDetail(Base):
    __tablename__ = "trekking_details"

    id        = Column(Integer, primary_key=True)
    spot_id   = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), unique=True)

    bathrooms     = Column(Boolean, nullable=True)
    potable_water = Column(Boolean, nullable=True)
    pet_friendly  = Column(Boolean, nullable=True)
    kids_friendly = Column(Boolean, nullable=True)
    camping       = Column(Boolean, nullable=True)
    parking       = Column(Boolean, nullable=True)
    fire_pits     = Column(Boolean, nullable=True)
    shelter       = Column(Boolean, nullable=True)
    accessible    = Column(Boolean, nullable=True)
    signal        = Column(Boolean, nullable=True)

    spot = relationship("SpotDB", back_populates="trekking_detail")


class Amenity(Base):
    __tablename__ = "amenities"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True)

    spots = relationship("SpotAmenity", back_populates="amenity")

class SpotAmenity(Base):
    __tablename__ = "spot_amenities"

    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), primary_key=True)
    amenity_id = Column(Integer, ForeignKey("amenities.id"), primary_key=True)

    spot = relationship("SpotDB", back_populates="amenities")
    amenity = relationship("Amenity", back_populates="spots")


class Route(ReviewedContent, Base):
    __tablename__ = "routes"

    id = Column(Integer, primary_key=True, index=True)

    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), index=True)
    spot = relationship("SpotDB", back_populates="routes")

    name = Column(String)

    distance_km = Column(Float)
    duration_hours = Column(Float)
    elevation_gain = Column(Integer)
    elevation_loss = Column(Integer)

    max_altitude = Column(Integer)
    min_altitude = Column(Integer)

    difficulty = Column(String)        # fácil / moderado / difícil
    route_type = Column(String)        # circular / ida y vuelta

    technical_level = Column(String)   # bajo / medio / alto
    physical_demand = Column(String)   # bajo / medio / alto

    # Cómo es el recorrido, qué se ve, qué tener en cuenta.
    description = Column(Text, nullable=True)

    slug = Column(String, nullable=True, index=True)

    # Para llevar de /trekkingRoute/{id} (la dirección vieja) a la página de
    # la ruta dentro de su lugar.
    @property
    def spot_slug(self):
        return self.spot.slug if self.spot else None


class ClimbingSector(ReviewedContent, Base): 
    __tablename__ = "climbingsectors"
    
    id = Column(Integer, primary_key=True, index=True)
    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), index=True)

    name = Column(String)
    type = Column(String)
    max_altitude = Column(Integer)
    restrictions = Column(String)
    # Datos para el escalador; null = "no sé" (quien lo cargó no lo sabía).
    approach_minutes = Column(Integer, nullable=True)   # caminata hasta el sector
    sun_exposure     = Column(String, nullable=True)    # sol | sombra | mixto
    rock_type        = Column(String, nullable=True)    # granito | basalto | arenisca | cuarcita | caliza | otra
    slug = Column(String, nullable=True, index=True)

    spot = relationship("SpotDB", back_populates="climbing_sectors")
    routes = relationship("ClimbingRoute", back_populates="sector", cascade="all, delete-orphan")

class ClimbingRoute(ReviewedContent, Base):
    __tablename__ = "climbingroutes"

    id = Column(Integer, primary_key=True, index=True)
    sector_id = Column(Integer, ForeignKey("climbingsectors.id", ondelete="CASCADE"))

    name = Column(String)
    grade = Column(String)
    type = Column(String, nullable=True)
    bolts = Column(Integer)
    length = Column(Float)
    description = Column(String)

    sector = relationship("ClimbingSector", back_populates="routes")


class ItemPhoto(ReviewedContent, Base):
    """Hasta 3 fotos de una ruta de trekking, un sector o una vía de
    escalada, y una de cada reseña (item_photos.py). Las sube cualquier usuario logueado y pasan
    por revisión (salvo el admin): cada una es un aporte.

    Una sola tabla para los tres: subir, revisar, borrar y el tope de 3 son
    el mismo código; las FK mantienen el borrado en cascada. A lo sumo una
    de las cuatro FK va cargada: sin ninguna, es una foto propuesta para un
    lugar que no tiene (en revisión; al aprobarse pasa a spot_images)."""
    __tablename__ = "item_photos"
    __table_args__ = (
        CheckConstraint(
            "(CASE WHEN trekking_route_id IS NULL THEN 0 ELSE 1 END)"
            " + (CASE WHEN climbing_sector_id IS NULL THEN 0 ELSE 1 END)"
            " + (CASE WHEN climbing_route_id IS NULL THEN 0 ELSE 1 END)"
            " + (CASE WHEN review_id IS NULL THEN 0 ELSE 1 END) <= 1",
            name="item_photos_one_target",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    # El lugar (carpeta de Cloudinary "{spot_id}/..."): para validar la foto
    # y para borrar sus archivos si se borra el lugar.
    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), index=True, nullable=False)
    trekking_route_id = Column(Integer, ForeignKey("routes.id", ondelete="CASCADE"), index=True, nullable=True)
    climbing_sector_id = Column(Integer, ForeignKey("climbingsectors.id", ondelete="CASCADE"), index=True, nullable=True)
    climbing_route_id = Column(Integer, ForeignKey("climbingroutes.id", ondelete="CASCADE"), index=True, nullable=True)
    # La foto de una reseña (una por reseña; la sube su autor).
    review_id = Column(Integer, ForeignKey("reviews.id", ondelete="CASCADE"), index=True, nullable=True)
    cloudinary_public_id = Column(String, nullable=False)
    uploaded_by = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    trekking_route = relationship("Route")
    climbing_sector = relationship("ClimbingSector")
    climbing_route = relationship("ClimbingRoute")
    review = relationship("Review")
    spot = relationship("SpotDB")

    @property
    def is_spot_photo(self):
        """Propuesta para la galería del lugar (sin ruta, sector, vía ni reseña)."""
        return not (self.trekking_route_id or self.climbing_sector_id or self.climbing_route_id or self.review_id)

    @property
    def target_name(self):
        if self.is_spot_photo:
            return self.spot.name if self.spot else None
        if self.review is not None:
            return f"la reseña de {self.review.spot.name}" if self.review.spot else "una reseña"
        target = self.trekking_route or self.climbing_sector or self.climbing_route
        return target.name if target else None


class RouteTrack(ReviewedContent, Base):
    """El recorrido de una ruta de trekking sobre el mapa (route_tracks.py),
    de un GPX. Lo sube cualquier usuario logueado y pasa por revisión (salvo
    el admin). Uno por ruta. Aparte de routes: puede estar en revisión sin
    esconder la ruta, y los puntos no viajan en los listados."""
    __tablename__ = "route_tracks"

    id = Column(Integer, primary_key=True, index=True)
    route_id = Column(Integer, ForeignKey("routes.id", ondelete="CASCADE"), unique=True, nullable=False)
    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), index=True, nullable=False)
    # [[lat, lng, altura o null], ...], ya simplificado (hasta 1.500 puntos).
    points = Column(JSON, nullable=False)
    # Calculados del recorrido en el backend.
    distance_km = Column(Float, nullable=True)
    elevation_gain = Column(Integer, nullable=True)
    elevation_loss = Column(Integer, nullable=True)
    uploaded_by = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    route = relationship("Route")

    @property
    def target_name(self):
        return self.route.name if self.route else None


class User(Base):
    __tablename__ = "users"

    id       = Column(String, primary_key=True)  # el sub de Google
    email    = Column(String, unique=True, nullable=False)
    name     = Column(String, nullable=True)
    image    = Column(String, nullable=True)
    created_at        = Column(DateTime, default=datetime.utcnow)
    terms_accepted_at = Column(DateTime, nullable=True)
    favorites    = relationship("Favorite", back_populates="user")
    reviews      = relationship("Review", back_populates="user")


class SpotImage(Base):
    __tablename__ = "spot_images"

    id = Column(Integer, primary_key=True, index=True)
    spot_id = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), index=True)
    cloudinary_public_id = Column(String)
    is_main = Column(Boolean, default=False)
    order = Column(Integer, default=0)

    spot = relationship("SpotDB", back_populates="images")


class Favorite(Base):
    __tablename__ = "favorites"
 
    id         = Column(Integer, primary_key=True, index=True)
    user_id    = Column(String, ForeignKey("users.id"), nullable=False)
    spot_id    = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
 
    user = relationship("User", back_populates="favorites")
    spot = relationship("SpotDB", back_populates="favorites")
 
    # Un usuario no puede favoritear el mismo spot dos veces
    __table_args__ = (UniqueConstraint("user_id", "spot_id", name="uq_user_spot"),)

    

class Review(Base):
    __tablename__ = "reviews"

    # Una reseña por usuario y por lugar. Sin esto una sola persona podía
    # dejar reseñas ilimitadas sobre el mismo spot, todas contando para el
    # promedio y el total — que es lo que ordena el listado.
    # El nombre no puede ser "uq_user_spot": ese ya lo usa Favorite, y en
    # Postgres una constraint UNIQUE crea un índice, cuyos nombres son
    # únicos por esquema.
    __table_args__ = (UniqueConstraint("user_id", "spot_id", name="uq_review_user_spot"),)

    id         = Column(Integer, primary_key=True, index=True)
    spot_id    = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id    = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    rating     = Column(Integer, nullable=False)   # 1 a 5
    comment    = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    # NULL = nunca se editó. Se muestra como "editado" en la UI.
    updated_at = Column(DateTime(timezone=True), nullable=True)

    spot = relationship("SpotDB", back_populates="reviews")
    user = relationship("User", back_populates="reviews")


class Experience(ReviewedContent, Base):
    __tablename__ = "experiences"
    __table_args__ = (
        Index("idx_experiences_spot_id", "spot_id"),
        Index("idx_experiences_category_id", "category_id"),
    )

    id          = Column(Integer, primary_key=True)
    spot_id     = Column(Integer, ForeignKey("spots.id", ondelete="CASCADE"), nullable=False)
    category_id = Column(Integer, ForeignKey("categories.id"), nullable=False)
    title       = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)
    price       = Column(Numeric(10, 2), nullable=True)
    currency    = Column(String(3), default="UYU")
    schedule    = Column(String(255), nullable=True)
    contact     = Column(String(255), nullable=True)
    is_active   = Column(Boolean, default=True)
    created_at  = Column(DateTime, server_default=func.now())

    spot     = relationship("SpotDB", back_populates="experiences")
    category = relationship("Category")


@event.listens_for(Session, "do_orm_execute")
def hide_pending_contributions(state):
    """Los aportes pendientes no existen para ninguna consulta, salvo que la
    consulta lo pida con .execution_options(include_pending=True).

    Seguro por defecto: en vez de acordarse de filtrar is_approved en cada
    lectura pública (página del spot, rutas y sectores por slug, listados de
    surf/kayak, sitemap, conteo de vías, filtros de búsqueda, reseñas...),
    with_loader_criteria lo agrega a toda consulta de estos modelos — también
    en los JOIN y en las relaciones que se cargan a partir de ella. Las
    excepciones (revisión del admin, el autor, borrados) son pocas y se
    marcan a mano.
    """
    if (
        state.is_select
        and not state.is_column_load
        and not state.is_relationship_load
        and not state.execution_options.get("include_pending", False)
    ):
        state.statement = state.statement.options(
            with_loader_criteria(ReviewedContent, lambda cls: cls.is_approved == True, include_aliases=True)
        )



# Lo que cambia del lugar sin cambiar su información pública: moderación,
# baja del dueño y la propia fecha.
SPOT_META_FIELDS = {"owner_deleted_at", "rejection_reason", "rejected_at", "info_updated_at", "owner_email", "owner_phone"}


def _changed(obj) -> bool:
    from sqlalchemy import inspect
    return any(attr.history.has_changes() for attr in inspect(obj).attrs if attr.key not in SPOT_META_FIELDS)


def _spot_id_of(session: Session, obj):
    if isinstance(obj, ClimbingRoute):
        sector = session.get(ClimbingSector, obj.sector_id) if obj.sector_id else None
        return sector.spot_id if sector else None
    return getattr(obj, "spot_id", None)


@event.listens_for(Session, "before_flush")
def touch_spot_info(session, flush_context, instances):
    """Pone la fecha de "Última actualización" del lugar cuando cambia algo de
    su información pública (SpotDB.info_updated_at). Lo que está en revisión
    no cuenta hasta que se aprueba: aprobarlo es el cambio."""
    now = datetime.now(timezone.utc)
    touched: set[int] = set()
    with session.no_autoflush:
        for obj in list(session.new) + list(session.dirty) + list(session.deleted):
            if isinstance(obj, SpotDB):
                if obj in session.new or (obj in session.dirty and _changed(obj)):
                    obj.info_updated_at = now
                continue
            if not isinstance(obj, SPOT_INFO_MODELS):
                continue
            # La foto de una reseña es parte de la reseña, no del lugar.
            if isinstance(obj, ItemPhoto) and obj.review_id is not None:
                continue
            if obj in session.dirty and not _changed(obj):
                continue
            # Un aporte en revisión no cambia lo que se ve.
            if getattr(obj, "is_approved", True) is False:
                continue
            spot_id = _spot_id_of(session, obj)
            if spot_id:
                touched.add(spot_id)
        for spot_id in touched:
            spot = session.get(SpotDB, spot_id)
            if spot is not None:
                spot.info_updated_at = now


SPOT_INFO_MODELS = (
    SpotCategory, SpotAmenity, SpotImage, CampingDetail, GlampingDetail, GlampingAmenity, MotorhomeDetail,
    SurfDetail, KayakServiceDetail, TrekkingDetail, Route, ClimbingSector, ClimbingRoute, ItemPhoto,
    RouteTrack, Experience,
)


@event.listens_for(Session, "before_flush")
def keep_name_search(session, flush_context, instances):
    """spots.name_search sigue al nombre: al crear el lugar y al cambiarle el
    nombre (también cuando lo aprueba un pedido de cambio)."""
    from sqlalchemy import inspect
    from text_search import normalize
    for obj in list(session.new) + list(session.dirty):
        if isinstance(obj, SpotDB) and (obj in session.new or inspect(obj).attrs.name.history.has_changes()):
            obj.name_search = normalize(obj.name)


class BlogPost(Base):
    """Una nota del blog (blog.py). Por ahora se cargan con blog_import.py;
    después, desde el editor del admin. `map` y `blocks` son JSON ya
    validados por blog.clean_post: nunca se guardan tal cual llegan."""
    __tablename__ = "blog_posts"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String, unique=True, nullable=False, index=True)
    title = Column(String(150), nullable=False)
    summary = Column(String(300), nullable=True)
    # cloudinary_public_id, como SpotImage.
    cover_image = Column(String, nullable=True)
    # blog.CATEGORIES: rutas, refugios, consejos, equipo.
    category = Column(String(30), nullable=False, index=True)
    # Libre: "Bariloche, Argentina", "Lavalleja". Rumbo no tiene lugares en
    # todos lados, el blog sí.
    region = Column(String(100), nullable=True)
    # draft (no se ve) | published.
    status = Column(String(20), nullable=False, default="draft", server_default="draft", index=True)
    featured = Column(Boolean, nullable=False, default=False, server_default=false())
    # {"points": [...], "tracks": [...]} o null (nota sin mapa).
    map = Column(JSON, nullable=True)
    blocks = Column(JSON, nullable=False)
    # La ficha técnica: {"difficulty", "duration", "route_type", "season"}
    # (blog.clean_facts); la distancia y el desnivel salen del recorrido.
    facts = Column(JSON, nullable=True)
    # Quién la escribió (se muestra y va al marcado de Google). Vacío: Rumbo.
    author = Column(String(80), nullable=True)
    # Para mirar un borrador sin sesión: /blog/vista-previa/<token>. Lo crea
    # el admin desde el editor ("Link de vista previa").
    preview_token = Column(String(40), nullable=True, unique=True)
    published_at = Column(DateTime(timezone=True), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), nullable=True)


class BlogSave(Base):
    """Una guía del blog que alguien guardó ("Guardar esta guía"). Aparte de
    los favoritos de lugares (Favorite): son listas distintas en /favorites."""
    __tablename__ = "blog_saves"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    post_id = Column(Integer, ForeignKey("blog_posts.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (UniqueConstraint("user_id", "post_id", name="uq_blog_save_user_post"),)


class BlogPostSpot(Base):
    """Qué lugares de Rumbo nombra cada nota (en el mapa o en una tarjeta).
    Sale del JSON de la nota y se rearma al guardarla (blog.sync_spots): así
    "Aparece en estas guías" es una consulta y no leer todas las notas."""
    __tablename__ = "blog_post_spots"

    post_id = Column(Integer, ForeignKey("blog_posts.id", ondelete="CASCADE"), primary_key=True)
    spot_id = Column(Integer, primary_key=True, index=True)
