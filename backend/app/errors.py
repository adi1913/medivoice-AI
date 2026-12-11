"""Domain errors shared by the REST API and the voice agent tools."""

from __future__ import annotations

import logging

from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

log = logging.getLogger("medivoice")


class DomainError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(self, message: str, *, code: str | None = None):
        super().__init__(message)
        self.message = message
        if code:
            self.code = code


class NotFoundError(DomainError):
    status_code = 404
    code = "not_found"


class ConflictError(DomainError):
    """Slot already booked, appointment already cancelled, etc."""

    status_code = 409
    code = "conflict"


class ValidationError(DomainError):
    status_code = 422
    code = "invalid"


class ForbiddenError(DomainError):
    """E.g. cancelling with a phone number that doesn't own the appointment."""

    status_code = 403
    code = "forbidden"


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(DomainError)
    async def _domain(_req: Request, exc: DomainError):
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "code": exc.code})

    @app.exception_handler(RequestValidationError)
    async def _request_validation(_req: Request, exc: RequestValidationError):
        problems = "; ".join(f"{'.'.join(str(p) for p in e.get('loc', [])[1:]) or 'body'}: {e.get('msg')}" for e in exc.errors())
        return JSONResponse(status_code=422, content={"detail": problems or "Invalid request", "code": "invalid_request", "errors": jsonable_encoder(exc.errors())})

    @app.exception_handler(Exception)
    async def _unhandled(req: Request, exc: Exception):  # pragma: no cover - safety net
        log.exception("Unhandled error on %s %s", req.method, req.url.path)
        return JSONResponse(status_code=500, content={"detail": "Internal server error", "code": "internal"})
