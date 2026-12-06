"""Structured logging configuration with secret redaction."""

import logging

import structlog

REDACTED_KEYS = {"authorization", "cookie", "api_key", "secret", "token", "password"}


def redact_sensitive(_logger, _method_name, event_dict: dict) -> dict:
    for key in list(event_dict.keys()):
        if any(s in key.lower() for s in REDACTED_KEYS):
            event_dict[key] = "[REDACTED]"
    return event_dict


def configure_logging(app_env: str = "development") -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    processors = [
        structlog.contextvars.merge_contextvars,
        structlog.processors.add_log_level,
        structlog.processors.TimeStamper(fmt="iso", utc=True),
        redact_sensitive,
        structlog.processors.JSONRenderer()
        if app_env == "production"
        else structlog.dev.ConsoleRenderer(),
    ]
    structlog.configure(
        processors=processors,
        logger_factory=structlog.stdlib.LoggerFactory(),
        cache_logger_on_first_use=True,
    )
