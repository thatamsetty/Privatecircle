"""Run from backend: python -m scripts.migrate_sqlite_to_postgres BACKUP_FILE.

Supply the destination via PRIVATE_CIRCLE_MIGRATION_DATABASE_URL or the hidden
interactive prompt. This command uses the model metadata without app settings.
Use --neon-staging for a hidden direct-URL prompt and the fixed staging target.
"""

import argparse
import os
import re
import sqlite3
import sys
from getpass import GetPassWarning, getpass
from itertools import zip_longest
from pathlib import Path
from warnings import catch_warnings, simplefilter

from sqlalchemy import create_engine, func, inspect, select, text
from sqlalchemy.engine import make_url

from app.accounts.models import User
from app.conversations.models import ChatClearState, Message
from app.invitations.models import Invitation
from app.model_base import Base

TABLES = (User.__table__, Message.__table__, Invitation.__table__, ChatClearState.__table__)
MISSING_ROW = object()
NEON_STAGING_DATABASE = "private_circle_staging"


class MigrationError(Exception):
    pass


class DestinationNotEmpty(MigrationError):
    pass


def sqlite_backup_engine(backup_path):
    path = Path(backup_path).resolve(strict=True)
    if not path.is_file():
        raise MigrationError("SQLite backup")
    # An immutable connection must see all committed data in the backup file itself.
    for suffix in ("-wal", "-journal"):
        sidecar = path.with_name(path.name + suffix)
        if sidecar.is_file() and sidecar.stat().st_size:
            raise MigrationError("Standalone SQLite backup")
    uri = path.as_uri() + "?mode=ro&immutable=1"
    return create_engine("sqlite://", creator=lambda: sqlite3.connect(uri, uri=True), hide_parameters=True)


def postgres_engine(connection_url):
    url = make_url(connection_url)
    if url.get_backend_name() != "postgresql":
        raise MigrationError("PostgreSQL destination")
    if url.drivername == "postgresql":
        url = url.set(drivername="postgresql+psycopg")
    return create_engine(url, hide_parameters=True, pool_pre_ping=True)


def neon_staging_url(value):
    url = make_url(value)
    host = (url.host or "").lower()
    if url.get_backend_name() != "postgresql" or not url.username or not url.password:
        raise MigrationError("Direct Neon connection")
    if url.database != NEON_STAGING_DATABASE:
        raise MigrationError("Destination database check")
    if not re.fullmatch(r"(?:[a-z0-9][a-z0-9-]*\.)+neon\.tech", host) or host.split(".", 1)[0].endswith("-pooler"):
        raise MigrationError("Direct Neon connection")
    overrides = {"host", "hostaddr", "port", "dbname", "database", "service", "servicefile", "options"}
    if overrides.intersection(key.lower() for key in url.query):
        raise MigrationError("Direct Neon connection")
    if "sslmode" not in url.query:
        return url.update_query_dict({"sslmode": "require"})
    if url.query["sslmode"] not in {"require", "verify-ca", "verify-full"}:
        raise MigrationError("Neon TLS check")
    return url


def require_empty_destination(connection):
    inspector = inspect(connection)
    quote = connection.dialect.identifier_preparer.quote_identifier
    names = [
        f"{quote(schema)}.{quote(name)}"
        for schema in sorted(inspector.get_schema_names())
        if schema != "information_schema" and not schema.startswith("pg_")
        for name in sorted(inspector.get_table_names(schema=schema))
    ]
    if not names:
        return

    connection.exec_driver_sql(f"LOCK TABLE {', '.join(names)} IN SHARE ROW EXCLUSIVE MODE")
    for name in names:
        with connection.exec_driver_sql(f"SELECT 1 FROM {name} LIMIT 1") as rows:
            if rows.first() is not None:
                raise DestinationNotEmpty("Destination empty check")


def verify_rows(source, destination):
    counts = {}
    for table in TABLES:
        query = select(table).order_by(*table.primary_key.columns).execution_options(yield_per=500)
        count = 0
        with source.execute(query) as original, destination.execute(query) as imported:
            for before, after in zip_longest(original, imported, fillvalue=MISSING_ROW):
                if before is MISSING_ROW or after is MISSING_ROW or tuple(before) != tuple(after):
                    raise MigrationError(f"{table.name} field equality")
                count += 1
        counts[table.name] = count
    return counts


def verify_sequence(connection, schema, table, *, reset=False):
    quote = connection.dialect.identifier_preparer.quote_identifier
    table_name = f"{quote(schema)}.{quote(table.name)}"
    sequence = connection.execute(text("""
        SELECT n.nspname, c.relname
        FROM pg_catalog.pg_class AS c
        JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
        WHERE c.oid = CAST(pg_catalog.pg_get_serial_sequence(:table_name, 'id') AS regclass)
    """), {"table_name": table_name}).one_or_none()
    if sequence is None:
        raise MigrationError(f"{table.name} ID sequence")
    sequence_schema, sequence_name = sequence
    maximum = connection.scalar(select(func.max(table.c.id)))
    next_id = max(0, maximum or 0) + 1
    qualified = f"{quote(sequence_schema)}.{quote(sequence_name)}"
    if reset:
        # RESTART participates in the copy transaction.
        connection.exec_driver_sql(f"ALTER SEQUENCE {qualified} RESTART WITH {next_id}")
    position = connection.exec_driver_sql(f"SELECT last_value, is_called FROM {qualified}").one()
    if position != (next_id, False):
        raise MigrationError(f"{table.name} ID sequence position")


def migrate(backup_path, destination_url, *, expected_database=None):
    url = make_url(destination_url)
    expected_database = expected_database or url.database
    if not expected_database or url.database != expected_database:
        raise MigrationError("Destination database check")

    source = sqlite_backup_engine(backup_path)
    try:
        destination = postgres_engine(url)
        try:
            with source.connect() as original:
                if original.exec_driver_sql("PRAGMA quick_check").scalars().all() != ["ok"]:
                    raise MigrationError("SQLite integrity")
                with destination.begin() as imported:
                    if imported.scalar(text("SELECT pg_catalog.current_database()")) != expected_database:
                        raise MigrationError("Destination database check")
                    imported.exec_driver_sql("SET LOCAL row_security = off")
                    require_empty_destination(imported)
                    Base.metadata.create_all(imported, tables=TABLES)
                    require_empty_destination(imported)

                    for table in TABLES:
                        with original.execute(select(table).execution_options(yield_per=500)) as rows:
                            for batch in rows.mappings().partitions(500):
                                imported.execute(table.insert(), [dict(row) for row in batch])

                    verify_rows(original, imported)
                    schema = inspect(imported).default_schema_name
                    for table in TABLES:
                        if "id" in table.c:
                            verify_sequence(imported, schema, table, reset=True)

                with destination.connect() as committed:
                    counts = verify_rows(original, committed)
                    for table in TABLES:
                        if "id" in table.c:
                            verify_sequence(committed, schema, table)
                    return counts
        finally:
            destination.dispose()
    finally:
        source.dispose()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backup", type=Path)
    parser.add_argument("--neon-staging", action="store_true", help="Prompt for a direct Neon URL for private_circle_staging")
    args = parser.parse_args()
    try:
        url = None if args.neon_staging else os.environ.get("PRIVATE_CIRCLE_MIGRATION_DATABASE_URL")
        if not url:
            if not sys.stdin.isatty():
                raise MigrationError("Hidden interactive prompt")
            with catch_warnings():
                simplefilter("error", GetPassWarning)
                url = getpass("Direct Neon staging URL: " if args.neon_staging else "PostgreSQL destination URL: ")
        if args.neon_staging:
            target = neon_staging_url(url)
            for option in ("PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE", "PGOPTIONS"):
                os.environ.pop(option, None)
            counts = migrate(args.backup, target, expected_database=NEON_STAGING_DATABASE)
        else:
            counts = migrate(args.backup, url)
    except GetPassWarning:
        print("Hidden interactive prompt: FAIL", file=sys.stderr)
        return 1
    except MigrationError as error:
        print(f"{error}: FAIL", file=sys.stderr)
        return 1
    except Exception:
        print("Migration: FAIL", file=sys.stderr)
        return 1

    for table, count in counts.items():
        print(f"{table}: {count} source, {count} destination")
    print("SQLite integrity: PASS")
    print("Destination database check: PASS")
    print("Destination empty check: PASS")
    print("Committed field equality: PASS")
    print("Committed ID sequence positions: PASS")
    print("Migration: PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
