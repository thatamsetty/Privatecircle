from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .accounts.routes import router as accounts
from .conversations.realtime import Hub, router as realtime
from .conversations.routes import router as conversations
from .invitations.routes import router as invitations
from .media.routes import router as media
from .config import settings
from .database import Base, SessionLocal


@asynccontextmanager
async def lifespan(app):
    Base.metadata.create_all(SessionLocal.kw["bind"])
    app.state.hub = Hub()
    yield


app = FastAPI(title="Private Circle", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=settings.origins,
    allow_methods=["GET", "POST"], allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(RequestValidationError)
async def validation_error(request, error):
    fields = [{"field": item["loc"][-1], "message": item["msg"]} for item in error.errors()]
    return JSONResponse(status_code=422, content={"detail": fields})


app.include_router(accounts)
app.include_router(conversations)
app.include_router(invitations)
app.include_router(media)
app.include_router(realtime)
