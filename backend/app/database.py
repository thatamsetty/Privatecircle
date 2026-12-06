from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from .config import settings
from .model_base import Base


def make_sessions(url):
    database_url = make_url(url)
    if database_url.drivername == "postgresql":
        database_url = database_url.set(drivername="postgresql+psycopg")

    backend = database_url.get_backend_name()
    options = {}
    if backend == "sqlite":
        options["connect_args"] = {"check_same_thread": False}
    elif backend == "postgresql":
        options["pool_pre_ping"] = True

    engine = create_engine(database_url, **options)
    if backend == "sqlite":
        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys = ON")

    return sessionmaker(bind=engine, expire_on_commit=False)


SessionLocal = make_sessions(settings.database_url)


def get_db():
    with SessionLocal() as db:
        yield db
