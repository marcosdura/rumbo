"""observability.py: los logs INFO se ven."""
import logging

import observability


def test_los_logs_info_se_ven(monkeypatch):
    monkeypatch.delenv("LOG_LEVEL", raising=False)
    root = logging.getLogger()
    old_handlers, old_level = root.handlers[:], root.level
    root.handlers = []
    try:
        observability.setup()
        assert logging.getLogger("rumbo.prueba.observability").isEnabledFor(logging.INFO)
    finally:
        root.handlers, root.level = old_handlers, old_level
