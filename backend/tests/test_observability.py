"""observability.py: logs siempre; Sentry solo con SENTRY_DSN."""
import logging

import observability


def test_sin_dsn_no_arranca_sentry(monkeypatch):
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    called = []
    monkeypatch.setattr("sentry_sdk.init", lambda **kw: called.append(kw))
    observability.setup()
    assert called == []


def test_con_dsn_arranca_sin_datos_personales(monkeypatch):
    monkeypatch.setenv("SENTRY_DSN", "https://abc@o1.ingest.sentry.io/1")
    monkeypatch.setenv("RAILWAY_ENVIRONMENT_NAME", "production")
    called = []
    monkeypatch.setattr("sentry_sdk.init", lambda **kw: called.append(kw))
    observability.setup()
    assert called[0]["send_default_pii"] is False
    assert called[0]["environment"] == "production"
    assert called[0]["traces_sample_rate"] == 0


def test_los_logs_info_se_ven(monkeypatch):
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    monkeypatch.delenv("LOG_LEVEL", raising=False)
    root = logging.getLogger()
    old_handlers, old_level = root.handlers[:], root.level
    root.handlers = []
    try:
        observability.setup()
        assert logging.getLogger("rumbo.prueba.observability").isEnabledFor(logging.INFO)
    finally:
        root.handlers, root.level = old_handlers, old_level
