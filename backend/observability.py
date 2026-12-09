"""Los logs del backend.

Sin esto Python muestra solo WARNING para arriba, y los log.info (por
ejemplo, cuántas fotos borró la limpieza de Cloudinary) no aparecían en los
logs de Railway. LOG_LEVEL los cambia (DEBUG, INFO, WARNING...).
"""
import logging
import os


def setup() -> None:
    level = os.getenv("LOG_LEVEL", "INFO").upper()
    logging.basicConfig(level=level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    # basicConfig no hace nada si algo ya configuró el logging: el nivel, igual.
    logging.getLogger().setLevel(level)
