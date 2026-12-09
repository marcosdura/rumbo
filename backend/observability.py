"""Saber qué pasa en producción: los logs y los errores.

- Logs: sin esto Python muestra solo WARNING para arriba, y los log.info
  (por ejemplo, cuántas fotos borró la limpieza de Cloudinary) no aparecían en
  los logs de Railway. LOG_LEVEL los cambia (DEBUG, INFO, WARNING...).
- Errores: con SENTRY_DSN, cada excepción sin manejar (y cada log.exception)
  llega a Sentry con el pedido que la causó. Sin la variable no se manda nada
  (local, tests). No se mandan datos personales (send_default_pii=False):
  ni IPs, ni cookies, ni el header Authorization.
"""
import logging
import os


def setup() -> None:
    level = os.getenv("LOG_LEVEL", "INFO").upper()
    logging.basicConfig(level=level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    # basicConfig no hace nada si algo ya configuró el logging: el nivel, igual.
    logging.getLogger().setLevel(level)
    dsn = os.getenv("SENTRY_DSN")
    if not dsn:
        return
    import sentry_sdk
    sentry_sdk.init(
        dsn=dsn,
        environment=os.getenv("SENTRY_ENVIRONMENT") or os.getenv("RAILWAY_ENVIRONMENT_NAME") or "production",
        release=os.getenv("RAILWAY_GIT_COMMIT_SHA"),
        send_default_pii=False,
        # Solo errores: el rendimiento (traces) gasta la cuota gratis.
        traces_sample_rate=float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "0")),
    )
